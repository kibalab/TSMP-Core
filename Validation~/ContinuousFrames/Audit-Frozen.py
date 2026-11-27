"""Audit complete frozen runs; never promote partial runs to passing evidence."""
from pathlib import Path
import argparse, csv, json, math, statistics

def read(path):
    with path.open(encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f))

def percentile(values, fraction=.95):
    return sorted(values)[math.ceil(len(values)*fraction)-1]

def audit(root, expected, single_side=False):
    status=root/'status.txt'
    assert status.exists() and status.read_text().startswith('PASS'), 'incomplete or failed run'
    summaries=read(root/'summary.csv')
    assert len(summaries)==expected, ('missing blocks',len(summaries),expected)
    rows=[]; settings=None;materials=None
    for summary in summaries:
        case=summary['case']; side=case.rsplit('-',1)[1][0]
        show=read(root/f'{case}-show.csv')[0]
        current=read(root/f'{case}-settings.csv')
        if settings is None: settings=current
        assert current==settings, (case,'unequal effective settings')
        material_file=root/f'{case}-materials.csv'
        if material_file.exists():
            current_materials=read(material_file)
            if materials is None:materials=current_materials
            assert current_materials==materials,(case,'unequal material/shader properties')
        elif materials is not None:raise AssertionError((case,'missing material snapshot'))
        cpu=read(root/f'{case}-receiver-cpu.csv')
        values=[float(r['receiverCpuMs']) for r in cpu]
        assert len(cpu)==int(show['unityFrames']) and len({r['unityFrame'] for r in cpu})==len(cpu)
        assert abs(percentile(values)-float(show['receiverCpuP95Ms']))<.00011
        assert abs(sum(values)-float(show['receiverCpuTotalMs']))<len(cpu)*.000051
        begin,end=float(show['beginSeconds']),float(show['endSeconds'])
        pubs=read(root/f'{case}-publications.csv'); apps=read(root/f'{case}-applications.csv')
        measured={int(r['id']) for r in pubs if r['inMeasuredWindow'].lower()=='true'}
        received=[int(r['id']) for r in apps if r['inMeasuredWindow'].lower()=='true']
        assert len(measured)==int(summary['published']) and len(received)==len(set(received))
        assert len(received)==int(summary['receivedAfterDrain']) and set(received)<=measured
        times=sorted(float(r['appliedSeconds']) for r in apps if begin<=float(r['appliedSeconds'])<end)
        assert len(times)==int(show['appliedInWindow'])
        boundaries=[begin]+times+[end]
        gap=max(b-a for a,b in zip(boundaries,boundaries[1:]))*1000
        assert abs(gap-float(show['longestWithoutUpdateMs']))<.00011
        chosen_gap=gap;chosen_count=len(times);clock='Udon float callback timestamp'
        precise=root/f'{case}-precise-applications.csv'
        if precise.exists():
            observations=read(precise)
            assert [r['id'] for r in observations]==[r['id'] for r in apps],(case,'precise observer lost/reordered applications')
            accurate=sorted(float(r['callbackObservedSeconds']) for r in observations if begin<=float(r['callbackObservedSeconds'])<end)
            edges=[begin]+accurate+[end]
            chosen_gap=max(b-a for a,b in zip(edges,edges[1:]))*1000;chosen_count=len(accurate)
            clock='SDK host double clock immediately after actual marker VM callback return; observer overhead included in decoder CPU scope'
        attempts=read(root/f'{case}-cue-attempts.csv')
        wire=read(root/f'{case}-cue-wire.csv'); receipts=read(root/f'{case}-cue-receipts.csv')
        accepted={int(r['eventId']) for r in attempts if r['accepted'].lower()=='true'}
        emitted={int(r['eventId']) for r in wire}; delivered=[int(r['eventId']) for r in receipts]
        assert accepted==emitted==set(delivered) and len(delivered)==len(set(delivered))
        assert len(accepted)==int(show['cuesAcceptedWholeRun'])==int(show['cuesReceivedWholeRun'])
        assert len(attempts)==int(show['cuesAttemptedWholeRun']) and len(wire)==int(show['cueWireOccurrences'])
        assert all(int(show[k])==0 for k in ['cuesRejectedWholeRun','cuesPendingAfterDrain','cuesMissingAfterDrain','cueDuplicates','cueUnexpected'])
        assert show['cueWorkComplete']=='True' and int(summary['corrupt'])==0 and int(summary['outOfOrder'])==0
        rows.append(dict(case=case,side=side,cpuP95Ms=float(show['receiverCpuP95Ms']),
            cpuTotalMs=float(show['receiverCpuTotalMs']),cpuPerApplicationMs=float(show['receiverCpuPerApplicationMs']),
            frames=len(values),published=len(measured),appliedWindow=len(times),receivedAfterDrain=len(received),
            missingStateIds=sorted(measured-set(received)),applyHz=chosen_count/(end-begin),longestGapMs=chosen_gap,
            floatLongestGapMs=gap,preciseAppliedWindow=chosen_count,callbackClock=clock,
            rpcAccepted=len(accepted),rpcWire=len(wire),rpcReceived=len(delivered)))
    a=[r for r in rows if r['side']=='A']; b=[r for r in rows if r['side']=='B']
    if single_side:
        assert expected==1 and (not a or not b),'single-side mode requires exactly one observed block'
        result={'run':str(root),'blocks':rows,'audit':'PASS','mode':'Single-side functional soak; no A/B performance inference',
            'localServiceTargetMet':all(r['applyHz']>=29 and r['longestGapMs']<=100 for r in rows)}
        (root/'audit.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
        print(json.dumps({k:v for k,v in result.items() if k!='blocks'},indent=2));return result
    assert len(a)==len(b), 'unbalanced A/B'
    # Adjacent blocks are paired with alternating within-pair order (AB, BA).
    pairs=[]
    for index in range(0,len(rows),2):
        pair={r['side']:r for r in rows[index:index+2]}; assert set(pair)=={'A','B'}
        pairs.append({k:pair['B'][k]-pair['A'][k] for k in ['cpuP95Ms','cpuTotalMs','cpuPerApplicationMs','appliedWindow']})
    result={'run':str(root),'blocks':rows,'pairDifferencesBminusA':pairs,
        'p95MedianA':statistics.median(r['cpuP95Ms'] for r in a),'p95MedianB':statistics.median(r['cpuP95Ms'] for r in b),
        'positiveP95Pairs':sum(p['cpuP95Ms']>0 for p in pairs),
        'localServiceTargetMet':all(r['applyHz']>=29 and r['longestGapMs']<=100 for r in rows),
        'audit':'PASS', 'scope':'SDK editor VM outermost receiver Interpret, synchronous children included; sender/GPU wait/world excluded'}
    (root/'audit.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps({k:v for k,v in result.items() if k not in ['blocks']},ensure_ascii=False,indent=2))
    return result

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('root',type=Path);parser.add_argument('--blocks',type=int,default=12)
    parser.add_argument('--single-side',action='store_true')
    args=parser.parse_args();audit(args.root,args.blocks,args.single_side)
