"""Audit complete frozen runs; never promote partial runs to passing evidence."""
from pathlib import Path
import argparse, csv, json, math, statistics, struct

if not __debug__:
    raise RuntimeError('Audit assertions require Python without -O')

def read(path):
    with path.open(encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f))

def percentile(values, fraction=.95):
    return sorted(values)[math.ceil(len(values)*fraction)-1]

def ordered_times(records, field, case):
    times = [float(row[field]) for row in records]
    assert all(map(math.isfinite, times)), (case, 'nonfinite timestamp', field)
    assert all(a <= b for a, b in zip(times, times[1:])), (case, 'clock moved backwards', field)
    return times

def application_window(times, begin, end):
    inside = [t for t in times if begin <= t < end]
    edges = [begin, *inside, end]
    return len(inside), max(b - a for a, b in zip(edges, edges[1:])) * 1000

def as_float32(timestamp):
    return struct.unpack('f', struct.pack('f', timestamp))[0]

def check_rpc_schedule(case, attempts, wire, receipts, repeats):
    # Normal show profiles leave enough time to empty the queue between cues.
    # The last cue may finish its repeats in drain after state publication stops.
    ids = list(range(1, len(attempts) + 1))
    assert [int(row['eventId']) for row in attempts] == ids, (case, 'unexpected scheduled RPC ID')
    expected_frames = [(int(row['eventId']), int(row['publicationId']) + offset)
                       for row in attempts for offset in range(repeats)]
    observed_frames = [(int(row['eventId']), int(row['frameIndex'])) for row in wire]
    assert observed_frames == expected_frames, (case, 'unexpected queued RPC or repeat frame')
    assert [int(row['eventId']) for row in receipts] == ids, (case, 'unexpected receipt sequence')

def check_rpc_timeline(case, pubs, attempts, wire, receipts):
    # The frozen show starts with marker and encoder frame 1. Each successful
    # publication advances both. Drain writes RPC-only frames after the final marker.
    queued = {}
    for record in attempts:
        event = int(record['eventId'])
        source = pubs[int(record['publicationId']) - 1]
        when = float(record['timeSeconds'])
        assert record['accepted'].lower() == 'true', (case, 'scheduled RPC rejected', event)
        assert float(source['sentSeconds']) <= when <= float(source['publishedSeconds']), (case, 'RPC queued outside publication', event)
        queued[event] = when

    first_emit = {}
    previous_frame = 0
    wire_times = ordered_times(wire, 'timeSeconds', case)
    for record, when in zip(wire, wire_times):
        event, frame = int(record['eventId']), int(record['frameIndex'])
        assert frame > previous_frame and when >= queued[event], (case, 'RPC frame order or emission before admission', event)
        if frame <= len(pubs):
            source = pubs[frame - 1]
            assert float(source['sentSeconds']) <= when <= float(source['publishedSeconds']), (case, 'RPC emitted outside recorded frame', frame)
        else:
            assert frame == max(len(pubs), previous_frame) + 1 and when >= float(pubs[-1]['publishedSeconds']), (case, 'RPC drain frame or time mismatch', frame)
        previous_frame = frame
        first_emit.setdefault(event, when)

    # The Udon probe stores float timestamps. Compare on its own clock grid.
    receipt_times = ordered_times(receipts, 'timeSeconds', case)
    for record, when in zip(receipts, receipt_times):
        event = int(record['eventId'])
        assert as_float32(when) >= as_float32(first_emit[event]), (case, 'RPC receipt precedes first emission', event)


def audit(root, expected, single_side=False, save=True):
    status=root/'status.txt'
    assert status.exists() and status.read_text().startswith('PASS'), 'incomplete or failed run'
    summaries=read(root/'summary.csv')
    assert len(summaries)==expected, ('missing blocks',len(summaries),expected)
    for key in ('path','codec','width','height','valueBytes','sample','sendTarget','loopTarget','seconds','publicationMode'):
        assert len({r[key] for r in summaries})==1,('unequal workload across blocks',key)
    rows=[]; settings=None;materials=None
    has_materials=[(root/f"{s['case']}-materials.csv").exists() for s in summaries]
    assert all(has_materials) or not any(has_materials), 'partial material snapshots'
    has_precise=[(root/f"{s['case']}-precise-applications.csv").exists() for s in summaries]
    assert all(has_precise) or not any(has_precise), 'mixed callback clocks across blocks'
    config_path=root/'run-config.json'
    if config_path.is_file():
        config=json.loads(config_path.read_text(encoding='utf-8-sig'))
        if 'preciseCallbacks' in config:
            assert config['preciseCallbacks'] is all(has_precise), 'observed callback clock disagrees with configuration'
    for index,summary in enumerate(summaries):
        case=summary['case']; side=case.rsplit('-',1)[1][0]
        if not single_side:
            expected_label='ABBA'[index%4]+str(index+1)
            assert case.rsplit('-',1)[1]==expected_label,(case,'incorrect ABBA block order',expected_label)
        show=read(root/f'{case}-show.csv')[0]
        current=read(root/f'{case}-settings.csv')
        if settings is None: settings=current
        assert current==settings, (case,'unequal effective settings')
        # Independently spell out the declared workload. Equal but accidentally
        # empty field bindings on both sides cannot satisfy a show comparison.
        workload=case.rsplit('-frozen-',1)[0]
        profiles={
            'show-cues':(['packet']+['intensity']*32,3,2,8),
            'show-cues-repeat3':(['packet']+['intensity']*32,3,3,8),
            'show-duet':(['packet','poseBytes','poseBytes','intensity'],15,4,8),
            'show-large':(['packet'],0,2,4096),
        }
        fields,interval,repeat_target,marker_bytes=profiles[workload]
        bound={(r['owner'],r['field']):r['value'] for r in current}
        names='System.String[]['+';'.join(fields)+']'
        assert all(bound[owner,'bindingFieldNames']==names for owner in ('encoder','decoder')),(case,'wrong effective show field bindings')
        assert int(summary['valueBytes'])==marker_bytes and int(summary['sendTarget'])==30,(case,'wrong publication workload')
        material_file=root/f'{case}-materials.csv'
        if material_file.exists():
            current_materials=read(material_file)
            if materials is None:materials=current_materials
            assert current_materials==materials,(case,'unequal material/shader properties')
        elif materials is not None:raise AssertionError((case,'missing material snapshot'))
        cpu=read(root/f'{case}-receiver-cpu.csv')
        values=[float(r['receiverCpuMs']) for r in cpu]
        assert values and all(math.isfinite(x) and x>=0 for x in values),(case,'invalid raw receiver CPU')
        assert len(cpu)==int(show['unityFrames']) and len({r['unityFrame'] for r in cpu})==len(cpu)
        assert abs(percentile(values)-float(show['receiverCpuP95Ms']))<.00011
        assert abs(sum(values)-float(show['receiverCpuTotalMs']))<len(cpu)*.000051
        begin,end=float(show['beginSeconds']),float(show['endSeconds'])
        pubs=read(root/f'{case}-publications.csv'); apps=read(root/f'{case}-applications.csv')
        assert end>begin and abs((end-begin)-float(summary['seconds']))<.00011,(case,'incorrect window duration')
        for records, label in ((pubs, 'publication'), (apps, 'application')):
            ids = [int(row['id']) for row in records]
            assert all(a < b for a, b in zip(ids, ids[1:])), (case, 'duplicate or out-of-order ID', label)
        assert all(int(row['id'])==i for i,row in enumerate(pubs,1)), (case, 'missing publication ID')
        ordered_times(pubs, 'sentSeconds', case)
        ordered_times(pubs, 'publishedSeconds', case)
        source_by_id={r['id']:r for r in pubs}
        assert all(float(r['sentSeconds'])<=float(r['publishedSeconds']) for r in pubs), (case, 'published before send')
        for app in apps:
            source=source_by_id.get(app['id'])
            assert source and all(app[k]==source[k] for k in ('sentSeconds','publishedSeconds','capturedSeconds')),(case,'unmatched application')
        for record in pubs+apps:
            assert (record['inMeasuredWindow'].lower()=='true')==(begin<=float(record['sentSeconds'])<end),(case,'bad source window flag')
        measured={int(r['id']) for r in pubs if r['inMeasuredWindow'].lower()=='true'}
        received=[int(r['id']) for r in apps if r['inMeasuredWindow'].lower()=='true']
        assert len(measured)==int(summary['published']) and len(received)==len(set(received))
        assert len(received)==int(summary['receivedAfterDrain']) and set(received)<=measured
        times=ordered_times(apps, 'appliedSeconds', case)
        assert all(t>=as_float32(float(app['publishedSeconds'])) for app,t in zip(apps,times)), (case, 'callback before publication')
        chosen_count,gap=application_window(times, begin, end)
        assert chosen_count==int(show['appliedInWindow'])
        assert abs(gap-float(show['longestWithoutUpdateMs']))<.00011
        chosen_gap=gap;clock='Udon float callback timestamp'
        precise=root/f'{case}-precise-applications.csv'
        if precise.exists():
            observations=read(precise)
            assert [r['id'] for r in observations]==[r['id'] for r in apps],(case,'precise observer lost/reordered applications')
            observed=ordered_times(observations, 'callbackObservedSeconds', case)
            # The VM reads the single-precision clock inside the callback; the
            # SDK observer reads the double-precision clock immediately after it.
            assert all(t>=float(app['publishedSeconds']) and as_float32(t)>=raw
                       for app,raw,t in zip(apps,times,observed)), (case, 'observer precedes publication or VM callback')
            times=observed
            chosen_count,chosen_gap=application_window(times, begin, end)
            clock='SDK host double clock immediately after actual marker VM callback return; observer overhead included in decoder CPU scope'
        late_times=[t for row,t in zip(apps,times) if t>=end and int(row['id']) in measured]
        actual_edges=[begin, *(t for t in times if begin<=t<end), *(late_times or [end])]
        through_last=max(b-a for a,b in zip(actual_edges,actual_edges[1:]))*1000
        attempts=read(root/f'{case}-cue-attempts.csv')
        expected_cues=[int(r['id']) for r in pubs if interval and (int(r['id'])-1)%interval==0]
        assert [int(r['publicationId']) for r in attempts]==expected_cues,(case,'incomplete or altered scheduled RPC work')
        wire=read(root/f'{case}-cue-wire.csv'); receipts=read(root/f'{case}-cue-receipts.csv')
        accepted={int(r['eventId']) for r in attempts if r['accepted'].lower()=='true'}
        assert len({r['eventId'] for r in attempts})==len(attempts),(case,'duplicate RPC attempt ID')
        emitted={int(r['eventId']) for r in wire}; delivered=[int(r['eventId']) for r in receipts]
        assert accepted==emitted==set(delivered) and len(delivered)==len(set(delivered))
        repeats=int(show['rpcRepeatFrames'])
        assert repeats==repeat_target==int(bound['encoder','transRpcRepeatFrames']),(case,'wrong RPC repeat setting')
        check_rpc_schedule(case, attempts, wire, receipts, repeats)
        check_rpc_timeline(case, pubs, attempts, wire, receipts)
        assert len(emitted)==int(show['cuesEmittedUnique']),(case,'incorrect unique RPC emission count')
        assert len(accepted)==int(show['cuesAcceptedWholeRun'])==int(show['cuesReceivedWholeRun'])
        assert len(attempts)==int(show['cuesAttemptedWholeRun']) and len(wire)==int(show['cueWireOccurrences'])
        assert all(int(show[k])==0 for k in ['cuesRejectedWholeRun','cuesPendingAfterDrain','cuesMissingAfterDrain','cueDuplicates','cueUnexpected'])
        assert show['cueWorkComplete']=='True' and int(summary['corrupt'])==0 and int(summary['outOfOrder'])==0
        rows.append(dict(case=case,side=side,cpuP95Ms=float(show['receiverCpuP95Ms']),
            cpuTotalMs=float(show['receiverCpuTotalMs']),cpuPerApplicationMs=float(show['receiverCpuTotalMs'])/chosen_count if chosen_count else None,
            frames=len(values),observationSeconds=end-begin,published=len(measured),appliedWindow=chosen_count,receivedAfterDrain=len(received),
            missingStateIds=sorted(measured-set(received)),applyHz=chosen_count/(end-begin),longestGapMs=chosen_gap,
            measuredIdsAppliedAfterEnd=len(late_times),longestGapThroughMeasuredDeliveryMs=through_last,
            floatLongestGapMs=gap,preciseAppliedWindow=chosen_count,callbackClock=clock,
            rpcAccepted=len(accepted),rpcWire=len(wire),rpcReceived=len(delivered)))
    a=[r for r in rows if r['side']=='A']; b=[r for r in rows if r['side']=='B']
    if single_side:
        assert expected==1 and (not a or not b),'single-side mode requires exactly one observed block'
        result={'run':str(root),'blocks':rows,'audit':'PASS','mode':'Single-side functional soak; no A/B performance inference',
            'localServiceTargetMet':all(r['applyHz']>=29 and r['longestGapMs']<=100 for r in rows)}
        if save:
            (root/'audit.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
            print(json.dumps({k:v for k,v in result.items() if k!='blocks'},indent=2))
        return result
    assert len(a)==len(b), 'unbalanced A/B'
    # Adjacent blocks are paired with alternating within-pair order (AB, BA).
    pairs=[]
    for index in range(0,len(rows),2):
        pair={r['side']:r for r in rows[index:index+2]}; assert set(pair)=={'A','B'}
        pairs.append({k:pair['B'][k]-pair['A'][k] if None not in (pair['A'][k],pair['B'][k]) else None
                      for k in ['cpuP95Ms','cpuTotalMs','cpuPerApplicationMs','appliedWindow']})
    result={'run':str(root),'blocks':rows,'pairDifferencesBminusA':pairs,
        'p95MedianA':statistics.median(r['cpuP95Ms'] for r in a),'p95MedianB':statistics.median(r['cpuP95Ms'] for r in b),
        'positiveP95Pairs':sum(p['cpuP95Ms']>0 for p in pairs),
        'localServiceTargetMet':all(r['applyHz']>=29 and r['longestGapMs']<=100 for r in rows),
        'audit':'PASS', 'scope':'SDK editor VM outermost receiver Interpret, synchronous children included; sender/GPU wait/world excluded'}
    if save:
        (root/'audit.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
        print(json.dumps({k:v for k,v in result.items() if k not in ['blocks']},ensure_ascii=False,indent=2))
    return result

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('root',type=Path);parser.add_argument('--blocks',type=int,default=12)
    parser.add_argument('--single-side',action='store_true')
    args=parser.parse_args();audit(args.root,args.blocks,args.single_side)
