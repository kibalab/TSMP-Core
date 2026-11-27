"""A practical performance gate over independently audited observations."""
from pathlib import Path
import copy,itertools,json,statistics,sys

def evaluate(data):
    rows=data['blocks'];a=[r for r in rows if r['side']=='A'];b=[r for r in rows if r['side']=='B']
    assert len(a)==len(b) and len(a)>=2
    def total(group,key):return sum(r[key] for r in group)
    a_rate=total(a,'appliedWindow')/total(a,'frames');b_rate=total(b,'appliedWindow')/total(b,'frames')
    a_cost=total(a,'cpuTotalMs')/total(a,'appliedWindow');b_cost=total(b,'cpuTotalMs')/total(b,'appliedWindow')
    ap=statistics.median(r['cpuP95Ms'] for r in a);bp=statistics.median(r['cpuP95Ms'] for r in b)
    diffs=[]
    for index in range(0,len(rows),2):
        pair={r['side']:r for r in rows[index:index+2]};diffs.append(pair['B']['cpuP95Ms']-pair['A']['cpuP95Ms'])
    # Exact paired sign-flip test; report it, but don't substitute it for workload checks.
    observed=abs(sum(diffs))
    p=sum(abs(sum(d*s for d,s in zip(diffs,signs)))>=observed-1e-12
        for signs in itertools.product((-1,1),repeat=len(diffs)))/(2**len(diffs))
    reduced=b_rate<a_rate*.995
    repeatable=sum(d>0 for d in diffs)>=max(2,len(diffs)-1)
    cpu_regression=repeatable and ((bp>ap*1.03 and bp-ap>.05) or b_cost>a_cost*1.03)
    service=all(r['applyHz']>=29 and r['longestGapMs']<=100 for r in rows)
    return dict(decision='HOLD' if reduced or cpu_regression or not service else 'NO_REGRESSION_OBSERVED',
        p95MedianA=ap,p95MedianB=bp,p95ChangePercent=(bp/ap-1)*100,
        aggregateCpuPerApplicationA=a_cost,aggregateCpuPerApplicationB=b_cost,
        cpuPerApplicationChangePercent=(b_cost/a_cost-1)*100,
        successfulApplicationsA=total(a,'appliedWindow'),successfulApplicationsB=total(b,'appliedWindow'),
        processedRateChangePercent=(b_rate/a_rate-1)*100,materiallyReducedWork=reduced,
        pairedP95BminusA=diffs,pairedSignFlipTwoSidedP=p,repeatableCpuRegression=cpu_regression,serviceTargetMet=service,
        practicalGate='HOLD: >=0.5% lower completed work rate, failed service target, or repeated CPU increase >3% and >0.05 ms p95 / >3% CPU per application; smaller changes remain reported',
        interpretation='No speedup claim: compare throughput, missing IDs, per-application CPU and bytecode identity separately.')

def controls(real):
    slow=copy.deepcopy(real)
    for row in slow['blocks']:
        if row['side']=='B':
            for key in ['cpuP95Ms','cpuTotalMs','cpuPerApplicationMs']:row[key]*=1.2
    assert evaluate(slow)['repeatableCpuRegression'] and evaluate(slow)['decision']=='HOLD'
    reduced=copy.deepcopy(real)
    for row in reduced['blocks']:
        if row['side']=='B':
            row['appliedWindow']=int(row['appliedWindow']*.8);row['cpuTotalMs']*=.8;row['cpuP95Ms']*=.8
    assert evaluate(reduced)['materiallyReducedWork'] and evaluate(reduced)['decision']=='HOLD'

def control_is_stable(data,result):
    values=[r['cpuP95Ms'] for r in data['blocks']]
    spread=(max(values)/min(values)-1)*100
    result['allBlockP95SpreadPercent']=spread
    # Either sign is noise in a same-program comparison. A false speedup must
    # not qualify the test any more than a false slowdown.
    median_shift=abs(result['p95ChangePercent'])>3 and abs(result['p95MedianB']-result['p95MedianA'])>.05
    stable=not(median_shift or abs(result['cpuPerApplicationChangePercent'])>3
        or abs(result['processedRateChangePercent'])>=.5 or spread>5 or not result['serviceTargetMet'])
    result['controlStable']=stable
    return stable

def strict_exit_code(result):
    # A reporting command can emit evidence for HOLD. A CI invocation must
    # fail closed when either the workload or its same-program control fails.
    return 0 if (result['decision']=='NO_REGRESSION_OBSERVED'
        and result.get('sameProgramControl',{}).get('controlStable') is True
        and result['serviceTargetMet']) else 2

if __name__=='__main__':
    root=Path(sys.argv[1]);data=json.loads((root/'audit.json').read_text(encoding='utf-8'))
    assert data['audit']=='PASS';controls(data);result=evaluate(data)
    result['equivalenceClaim']=False
    result['qualification']='Exploratory alert screen; thresholds chosen after primary observations. A passing screen does not prove a bounded regression or zero overhead.'
    if '--aa-root' in sys.argv:
        aa_root=Path(sys.argv[sys.argv.index('--aa-root')+1]);aa=json.loads((aa_root/'audit.json').read_text(encoding='utf-8'))
        calibration=evaluate(aa);result['sameProgramControl']=calibration
        if not control_is_stable(aa,calibration):
            result['decision']='INCONCLUSIVE_CONTROL_VARIATION'
            result['qualification']='Same-program control triggers the alert; this setup cannot qualify a regression smaller than its observed variability.'
    (root/'performance-gate.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
    print(json.dumps(result,indent=2))
    if '--require-qualified' in sys.argv:raise SystemExit(strict_exit_code(result))
