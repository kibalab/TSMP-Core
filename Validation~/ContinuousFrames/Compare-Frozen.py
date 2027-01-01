"""A practical performance gate over independently audited observations."""
from pathlib import Path
from contextlib import contextmanager
import copy,csv,importlib.util,itertools,json,re,statistics,sys

if not __debug__:
    raise RuntimeError('Audit assertions require Python without -O')

def window_seconds(block):
    if 'observationSeconds' in block:
        return block['observationSeconds']
    # Older audits saved the callback count and its exact window rate.
    return block['preciseAppliedWindow']/block['applyHz']

def read_csv(path):
    with path.open(encoding='utf-8-sig',newline='') as handle:
        return list(csv.DictReader(handle))

def load_audit(root):
    data=json.loads((root/'audit.json').read_text(encoding='utf-8'))
    assert data['audit']=='PASS', 'An independently audited complete run is required'
    # Reconstruct the metrics from the current raw evidence. An old PASS file
    # can survive a partial copy, a failed rerun or a subsequent edit.
    script=Path(__file__).with_name('Audit-Frozen.py')
    spec=importlib.util.spec_from_file_location('tsmp_raw_audit',script)
    auditor=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(auditor)
    return auditor.audit(root,len(data['blocks']),save=False)

@contextmanager
def record_invalid_evidence(output):
    try:
        yield
    except (AssertionError, OSError, ValueError, KeyError, IndexError, TypeError, csv.Error) as error:
        # Replace any previous passing decision before propagating the error.
        output.write_text(json.dumps(dict(decision='INVALID_EVIDENCE', reason=str(error)), indent=2), encoding='utf-8')
        raise

def project_versions_verified(root,config):
    versions=(config or {}).get('projectVersions')
    if not isinstance(versions,dict):
        return False
    baseline=versions.get('baseline')
    if not isinstance(baseline,dict) or baseline!=versions.get('candidate'):
        return False
    sdk=baseline.get('sdk')
    if not isinstance(sdk,dict):
        return False
    for package in ('com.vrchat.base','com.vrchat.worlds'):
        value=sdk.get(package)
        if not isinstance(value,str) or not re.fullmatch(r'\d+\.\d+\.\d+(?:[-+][\w.-]+)*',value):
            return False
    environment=root/'environment.txt'
    if not environment.is_file():
        return False
    unity=[line[6:].strip() for line in environment.read_text(encoding='utf-8-sig').splitlines() if line.startswith('Unity=')]
    return len(unity)==1 and bool(unity[0]) and unity[0]==baseline.get('unity')

def configured_identity(root,data,mode):
    path=root/'run-config.json'
    if not path.exists():
        return None
    config=json.loads(path.read_text(encoding='utf-8-sig'))
    assert config['mode']==mode,(root,'wrong experiment mode',config['mode'],mode)
    assert config['codec'] in ('RGB16','Luma4'),(root,'unknown codec')
    assert config['blocks']==len(data['blocks']) and config['blocks']%4==0,(root,'block count mismatch')
    hash_keys=('baselineProgramSha256','candidateProgramSha256','measuredProgramA','measuredProgramB')
    for key in hash_keys:
        assert re.fullmatch('[0-9a-fA-F]{64}',config[key]),(root,'invalid program hash',key)
    a=config['baselineProgramSha256'];b=config['candidateProgramSha256']
    assert config['measuredProgramA']==a and config['measuredProgramB']==(a if mode=='AA' else b),(root,'wrong selected program')
    assets=config['stagedAssetSha256']
    required={'TSMPEncoder','TSMPDecoder','TSMPNetworkHumanoidPoseSync','TSMPCodecLuma4','TSMPCodecRGB16','ContinuousFrameProbe'}
    assert set(assets)=={'A','B'} and all(set(side)>=required for side in assets.values()),(root,'incomplete staged assets')
    assert all(re.fullmatch('[0-9a-fA-F]{64}',value) for side in assets.values() for value in side.values())
    summaries=read_csv(root/'summary.csv')
    assert len(summaries)==len(data['blocks'])
    for index,block in enumerate(data['blocks']):
        case=block['case'];label='ABBA'[index%4]+str(index+1)
        assert case==f"show-{config['workload']}-frozen-{label}",(case,'workload or order mismatch')
        summary=summaries[index]
        assert (summary['case'],summary['path'],summary['codec'])==(case,'UdonVM','Codec_'+config['codec']),(case,'wrong observed codec/VM')
        assert abs(window_seconds(block)-config['observationSeconds'])<.00011,(case,'wrong duration')
        assert (root/f'{case}-materials.csv').is_file(),(case,'missing material capture')
        assert (root/f'{case}-precise-applications.csv').exists()==config['preciseCallbacks'],(case,'wrong callback clock')
        if config['codec']=='RGB16':
            settings={(r['owner'],r['field']):r['value'] for r in read_csv(root/f'{case}-settings.csv')}
            bits=[int(settings['codec1',key]) for key in ('rBits','gBits','bBits')]
            assert bits==config['bits'],(case,'effective RGB16 bits disagree with launcher')
    return config

def matched_setup(root,aa_root,left,right):
    if left is None or right is None or root.resolve()==aa_root.resolve():
        return False
    keys=('codec','bits','observationSeconds','warmupSeconds','workload','pinnedLogicalCore',
          'senderTiming','phaseTiming','preciseCallbacks','baselineProgramSha256','candidateProgramSha256','stagedAssetSha256')
    if any(left[k]!=right[k] for k in keys):
        return False
    if not project_versions_verified(root,left) or not project_versions_verified(aa_root,right):
        return False
    if left['projectVersions']!=right['projectVersions']:
        return False
    first=f"show-{left['workload']}-frozen-A1"
    for suffix in ('settings.csv','materials.csv'):
        name=f'{first}-{suffix}'
        if read_csv(root/name)!=read_csv(aa_root/name):
            return False
    return (root/'environment.txt').read_text(encoding='utf-8-sig')==(aa_root/'environment.txt').read_text(encoding='utf-8-sig')

def evaluate(data):
    rows=data['blocks'];a=[r for r in rows if r['side']=='A'];b=[r for r in rows if r['side']=='B']
    assert len(a)==len(b) and len(a)>=2
    def total(group,key):return sum(r[key] for r in group)
    def work_rate(group):
        return sum(r.get('completedWindow',r['appliedWindow']) for r in group)/sum(map(window_seconds,group))
    def per_application(group):
        count = total(group, 'appliedWindow')
        return total(group, 'cpuTotalMs') / count if count else None
    def change_percent(a, b):
        return (b/a-1)*100 if a and b is not None else None
    a_rate=work_rate(a)
    b_rate=work_rate(b)
    a_cost=per_application(a);b_cost=per_application(b)
    ap=statistics.median(r['cpuP95Ms'] for r in a);bp=statistics.median(r['cpuP95Ms'] for r in b)
    diffs=[];cost_diffs=[]
    for index in range(0,len(rows),2):
        pair={r['side']:r for r in rows[index:index+2]};diffs.append(pair['B']['cpuP95Ms']-pair['A']['cpuP95Ms'])
        a_unit=per_application([pair['A']]);b_unit=per_application([pair['B']])
        cost_diffs.append(b_unit-a_unit if a_unit is not None and b_unit is not None else None)
    # Exact paired sign-flip test; report it, but don't substitute it for workload checks.
    observed=abs(sum(diffs))
    p=sum(abs(sum(d*s for d,s in zip(diffs,signs)))>=observed-1e-12
        for signs in itertools.product((-1,1),repeat=len(diffs)))/(2**len(diffs))
    reduced=a_rate>0 and b_rate/a_rate<=.995+1e-12
    minimum_pairs=max(2,len(diffs)-1)
    p95_regression=sum(d>0 for d in diffs)>=minimum_pairs and bp>ap*1.03 and bp-ap>.05
    cost_regression=None not in cost_diffs and sum(d>0 for d in cost_diffs)>=minimum_pairs and b_cost>a_cost*1.03
    cpu_regression=p95_regression or cost_regression
    service=all(r['applyHz']>=29 and r['longestGapMs']<=100 for r in rows)
    comparable=bool(a_rate and ap and a_cost and None not in cost_diffs)
    return dict(decision='HOLD' if reduced or cpu_regression or not service or not comparable else 'NO_REGRESSION_OBSERVED',
        cpuComparisonAvailable=comparable,
        p95MedianA=ap,p95MedianB=bp,p95ChangePercent=change_percent(ap,bp),
        aggregateCpuPerApplicationA=a_cost,aggregateCpuPerApplicationB=b_cost,
        cpuPerApplicationChangePercent=change_percent(a_cost,b_cost),
        successfulApplicationsA=total(a,'appliedWindow'),successfulApplicationsB=total(b,'appliedWindow'),
        completedPerSecondA=a_rate,completedPerSecondB=b_rate,
        processedRateChangePercent=change_percent(a_rate,b_rate),materiallyReducedWork=reduced,
        pairedP95BminusA=diffs,pairedCpuPerApplicationBminusA=cost_diffs,pairedSignFlipTwoSidedP=p,
        repeatedP95Increase=p95_regression,repeatedCpuPerApplicationIncrease=cost_regression,
        repeatableCpuRegression=cpu_regression,serviceTargetMet=service,
        practicalGate='HOLD: >=0.5% lower completed work rate, failed service target, or repeated CPU increase >3% and >0.05 ms p95 / >3% CPU per application; smaller changes remain reported',
        interpretation='No speedup claim: compare throughput, missing IDs, per-application CPU and bytecode identity separately.')

def controls(real):
    slow=copy.deepcopy(real)
    # Set each B from its paired A. A very fast real candidate must not be
    # able to cancel out the deliberately injected regression.
    for index in range(0,len(slow['blocks']),2):
        pair={r['side']:r for r in slow['blocks'][index:index+2]}
        # Positive controls need a measurable reference even if the real
        # receiver never applied a state. These values exist only in the copy.
        reference=pair['A']
        if not all(reference.get(k) for k in ('appliedWindow','cpuTotalMs','cpuP95Ms')) or reference.get('completedWindow')==0:
            seconds=window_seconds(reference)
            count=max(1,round(seconds*30))
            reference.update(observationSeconds=seconds, appliedWindow=count, completedWindow=count,
                             cpuTotalMs=float(count), cpuP95Ms=1., cpuPerApplicationMs=1.)
        pair['B'].update(pair['A'],side='B')
    reduced=copy.deepcopy(slow)
    for row in slow['blocks']:
        if row['side']=='B':
            for key in ['cpuP95Ms','cpuTotalMs','cpuPerApplicationMs']:row[key]*=1.2
    assert evaluate(slow)['repeatableCpuRegression'] and evaluate(slow)['decision']=='HOLD'
    for row in reduced['blocks']:
        if row['side']=='B':
            row['observationSeconds']=window_seconds(row)
            row['appliedWindow']=int(row['appliedWindow']*.8);row['frames']=int(row['frames']*.8)
            if 'completedWindow' in row:row['completedWindow']=int(row['completedWindow']*.8)
            row['cpuTotalMs']*=.8;row['cpuP95Ms']*=.8
    assert evaluate(reduced)['materiallyReducedWork'] and evaluate(reduced)['decision']=='HOLD'

def control_is_stable(data,result):
    values=[r['cpuP95Ms'] for r in data['blocks']]
    spread=(max(values)/min(values)-1)*100 if min(values)>0 else None
    result['allBlockP95SpreadPercent']=spread
    if spread is None or not result['cpuComparisonAvailable']:
        result['controlStable']=False
        return False
    # Either sign is noise in a same-program comparison. A false speedup must
    # not qualify the test any more than a false slowdown.
    median_shift=abs(result['p95ChangePercent'])>3 and abs(result['p95MedianB']-result['p95MedianA'])>.05
    stable=not(median_shift or abs(result['cpuPerApplicationChangePercent'])>3
        or abs(result['processedRateChangePercent'])>=.5-1e-10 or spread>5 or not result['serviceTargetMet'])
    result['controlStable']=stable
    return stable

def strict_exit_code(result):
    # A reporting command can emit evidence for HOLD. A CI invocation must
    # fail closed when either the workload or its same-program control fails.
    return 0 if (result['decision']=='NO_REGRESSION_OBSERVED'
        and result.get('sameProgramControl',{}).get('controlStable') is True
        and result['serviceTargetMet']
        and result.get('comparisonIdentityVerified') is True) else 2

def assess_receiver(root,aa_root=None):
    data=load_audit(root)
    controls(data);result=evaluate(data)
    config=configured_identity(root,data,'AB')
    result['comparisonIdentityVerified']=False
    result['projectVersionsVerified']=project_versions_verified(root,config)
    result['equivalenceClaim']=False
    result['qualification']='Exploratory alert screen; thresholds chosen after primary observations. A passing screen does not prove a bounded regression or zero overhead.'
    if aa_root is not None:
        aa=load_audit(aa_root)
        calibration=evaluate(aa);result['sameProgramControl']=calibration
        aa_config=configured_identity(aa_root,aa,'AA')
        calibration['projectVersionsVerified']=project_versions_verified(aa_root,aa_config)
        result['comparisonIdentityVerified']=matched_setup(root,aa_root,config,aa_config)
        calibration['numericallyStable']=control_is_stable(aa,calibration)
        calibration['controlStable']=calibration['numericallyStable'] and calibration['projectVersionsVerified']
        if not calibration['numericallyStable']:
            result['decision']='INCONCLUSIVE_CONTROL_VARIATION'
            result['qualification']='Same-program control triggers the alert; this setup cannot qualify a regression smaller than its observed variability.'
        elif not result['comparisonIdentityVerified']:
            result['decision']='INCONCLUSIVE_COMPARISON_IDENTITY'
    return result

if __name__=='__main__':
    root=Path(sys.argv[1])
    output=root/'performance-gate.json'
    aa_root=Path(sys.argv[sys.argv.index('--aa-root')+1]) if '--aa-root' in sys.argv else None
    with record_invalid_evidence(output):
        result=assess_receiver(root,aa_root)
        output.write_text(json.dumps(result,indent=2),encoding='utf-8')
    print(json.dumps(result,indent=2))
    if '--require-qualified' in sys.argv:raise SystemExit(strict_exit_code(result))
