"""Compare successful outer Encoder VM calls and check independent receiver work.

Historical runs can report numerical alerts. Strict approval additionally needs
a compatible stable configured A/A run. Program hashes identify the staged
inputs and the launcher's selection, rather than bytes re-read from the VM.
"""
from pathlib import Path
import argparse,json,math,importlib.util
module_path=Path(__file__).with_name('compare_frozen.py')
if not module_path.exists():module_path=Path(__file__).with_name('Compare-Frozen.py')
spec=importlib.util.spec_from_file_location('tsmp_compare',module_path);module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
evaluate,controls,read=module.evaluate,module.controls,module.read_csv

def verify_calls(raw,n,total,p95):
    samples=sorted(float(r['ms']) for r in read(raw))
    assert len(samples)==n and all(math.isfinite(x) and x>=0 for x in samples),(raw,'invalid raw EncodeNow samples')
    # Samples use round-trip double precision; summary entries emit four decimals.
    assert abs(sum(samples)-total)<.000051,(raw,'incorrect raw EncodeNow total')
    assert abs(samples[math.ceil(n*.95)-1]-p95)<.000051,(raw,'incorrect raw EncodeNow p95')
def dataset(root):
    data=module.load_audit(root)
    data['receiver']=evaluate(data)
    for block in data['blocks']:
        case=block['case'];entries=read(root/f'{case}-sender-vm-entries.csv')
        encode_entries=[r for r in entries if r['entry']=='TSMPEncoder.EncodeNow']
        assert len(encode_entries)==1,(case,'exactly one EncodeNow entry required')
        entry=encode_entries[0]
        frames=read(root/f'{case}-sender-vm-frames.csv')
        ids=[int(f['unityFrame']) for f in frames]
        receiver_ids=[int(f['unityFrame']) for f in read(root/f'{case}-receiver-cpu.csv')]
        # Sender and receiver close their clocks separately within Update. A
        # receiver-only last observation occurs in the archived pinned runs.
        assert ids in (receiver_ids,receiver_ids[:-1]),(case,'sender frame IDs')
        frame_values=[float(f['vmMs']) for f in frames]
        entry_values=[float(e['totalMs']) for e in entries]
        assert all(math.isfinite(x) and x>=0 for x in frame_values+entry_values),(case,'invalid sender frame/entry totals')
        frame_sum=sum(frame_values)
        entry_sum=sum(entry_values)
        assert abs(frame_sum-entry_sum)<(len(frames)+len(entries))*.000051,(case,'sender total differs from raw Unity frames')
        show=read(root/f'{case}-show.csv')[0];begin,end=float(show['beginSeconds']),float(show['endSeconds'])
        published=read(root/f'{case}-publications.csv')
        n=int(entry['calls']);assert n>0 and n==block['published'],(case,'encoder samples do not match successful publications')
        total=float(entry['totalMs']);p95=float(entry['p95Ms'])
        assert math.isfinite(total) and math.isfinite(p95) and 0<p95<=total,(case,'invalid sender timing')
        raw=root/f'{case}-sender-encode-samples.csv'
        if raw.exists():verify_calls(raw,n,total,p95)
        times=sorted(float(r['publishedSeconds']) for r in published if begin<=float(r['publishedSeconds'])<end)
        edges=[begin]+times+[end]
        block.update(cpuP95Ms=p95,cpuTotalMs=total,rawSenderSamples=raw.exists(),observationSeconds=end-begin,
            completedWindow=len(times),
            cpuPerApplicationMs=total/n,appliedWindow=n,applyHz=len(times)/(end-begin),
            longestGapMs=max(b-a for a,b in zip(edges,edges[1:]))*1000)
    return data
def evaluate_workload(data):
    result=evaluate(data)
    # Publication deadlines alone cannot qualify the receiving workload. Keep
    # the independently audited receiver target even though CPU rows above
    # have deliberately been replaced with sender-entry observations.
    result['senderServiceTargetMet']=result['serviceTargetMet']
    result['receiverServiceTargetMet']=data['localServiceTargetMet']
    receiver=data['receiver']
    result['receiverProcessedRateChangePercent']=receiver['processedRateChangePercent']
    result['receiverMateriallyReducedWork']=receiver['materiallyReducedWork']
    result['rawSenderCallSamplesVerified']=all(b['rawSenderSamples'] for b in data['blocks'])
    result['serviceTargetMet']=result['senderServiceTargetMet'] and result['receiverServiceTargetMet']
    if not result['serviceTargetMet'] or result['receiverMateriallyReducedWork']:result['decision']='HOLD'
    return result

def identity(root,data,mode):
    config=module.configured_identity(root,data,mode)
    if config is None:return None
    assert config['codec']=='RGB16' and config['bits'] in ([4,4,4],[7,7,4]),(root,'invalid sender profile')
    assert config['senderTiming'] and config['phaseTiming'],(root,'sender phase timings required')
    assert config['baselineProgramSha256']!=config['candidateProgramSha256'],(root,'identical RGB16 A/B target')
    flags=[b['rawSenderSamples'] for b in data['blocks']]
    assert all(flags) or not any(flags),(root,'partial raw sender call samples')
    if config.get('rawSenderCallSamplesExpected'):
        assert all(flags),(root,'missing expected raw sender call samples')
    return config

def planned_sample(config,mode):
    if config is None:return False
    minimum_blocks=12 if mode=='AA' else 24
    return config['blocks']>=minimum_blocks and config['observationSeconds']>=60 and config['warmupSeconds']>=10

def control(root):
    data=dataset(root);config=identity(root,data,'AA');result=evaluate_workload(data)
    stable=module.control_is_stable(data,result)
    receiver_shift=result['receiverProcessedRateChangePercent']
    if receiver_shift is None or abs(receiver_shift)>=.5-1e-10:
        stable=False
    result['numericallyStable']=stable
    result['configuredIdentityVerified']=config is not None
    result['projectVersionsVerified']=module.project_versions_verified(root,config)
    result['plannedSampleMet']=planned_sample(config,'AA')
    result['controlStable']=stable and result['projectVersionsVerified'] and result['plannedSampleMet']
    result['identitySource']='Configured frozen asset hashes, launch selection and effective per-block profile; loaded bytecode is not re-hashed inside measurement.'
    if not stable:result['decision']='INCONCLUSIVE_CONTROL_VARIATION'
    elif config is None:result['decision']='INCONCLUSIVE_MISSING_RUN_CONFIG'
    elif not result['projectVersionsVerified']:result['decision']='INCONCLUSIVE_TOOLCHAIN_IDENTITY'
    elif not result['plannedSampleMet']:result['decision']='INCONCLUSIVE_INSUFFICIENT_SAMPLE'
    else:result['decision']='STABLE_CONTROL'
    return result,config

def assess(root,aa_root=None):
    data=dataset(root);controls(data);result=evaluate_workload(data)
    config=identity(root,data,'AB')
    result['comparisonIdentityVerified']=False
    result['projectVersionsVerified']=module.project_versions_verified(root,config)
    result['plannedSampleMet']=planned_sample(config,'AB')
    result['scope']='Successful outer Encoder.EncodeNow VM calls; per-call p95 and CPU per successful EncodeNow; nested codec and synchronous Unity APIs included, GPU completion excluded'
    result['equivalenceClaim']=False
    if aa_root is not None:
        calibration,aa_config=control(aa_root);result['sameProgramControl']=calibration
        result['comparisonIdentityVerified']=module.matched_setup(root,aa_root,config,aa_config)
        if not calibration['numericallyStable']:
            result['decision']='INCONCLUSIVE_CONTROL_VARIATION'
            result['qualification']='Same-program A/A variability prevents qualifying a smaller A/B CPU difference; no no-regression guarantee. Separate service-target failures remain authoritative.'
        elif not result['comparisonIdentityVerified']:
            result['decision']='INCONCLUSIVE_COMPARISON_IDENTITY'
        elif not calibration['plannedSampleMet'] or not result['plannedSampleMet']:
            result['decision']='INCONCLUSIVE_INSUFFICIENT_SAMPLE'
    return result

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root',type=Path)
    modes=parser.add_mutually_exclusive_group()
    modes.add_argument('--aa-root',type=Path)
    modes.add_argument('--control-only',action='store_true',help='Assess one same-program run before launching a comparison')
    parser.add_argument('--require-qualified',action='store_true')
    args=parser.parse_args()
    output=args.root/('sender-control-gate.json' if args.control_only else 'sender-performance-gate.json')
    with module.record_invalid_evidence(output):
        if args.control_only:
            result,_=control(args.root)
            code=0 if result['decision']=='STABLE_CONTROL' else 2
        else:
            result=assess(args.root,args.aa_root)
            code=module.strict_exit_code(result)
        output.write_text(json.dumps(result,indent=2),encoding='utf-8')
    print(json.dumps(result,indent=2))
    if args.require_qualified:raise SystemExit(code)
