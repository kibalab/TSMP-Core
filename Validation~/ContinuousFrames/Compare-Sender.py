"""Compare successful Encoder VM calls, not receiver callback/frame CPU."""
from pathlib import Path
import csv,json,sys,importlib.util
module_path=Path(__file__).with_name('compare_frozen.py')
if not module_path.exists():module_path=Path(__file__).with_name('Compare-Frozen.py')
spec=importlib.util.spec_from_file_location('tsmp_compare',module_path);module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
evaluate,controls=module.evaluate,module.controls

def read(path):
    with path.open(encoding='utf-8-sig',newline='') as f:return list(csv.DictReader(f))
def dataset(root):
    data=json.loads((root/'audit.json').read_text(encoding='utf-8'))
    assert data['audit']=='PASS','An independently audited complete run is required'
    for block in data['blocks']:
        case=block['case'];entry=next(r for r in read(root/f'{case}-sender-vm-entries.csv') if r['entry']=='TSMPEncoder.EncodeNow')
        show=read(root/f'{case}-show.csv')[0];begin,end=float(show['beginSeconds']),float(show['endSeconds'])
        published=read(root/f'{case}-publications.csv')
        n=int(entry['calls']);assert n==block['published'],(case,'encoder samples do not match successful publications')
        times=sorted(float(r['publishedSeconds']) for r in published if begin<=float(r['publishedSeconds'])<end)
        edges=[begin]+times+[end]
        block.update(cpuP95Ms=float(entry['p95Ms']),cpuTotalMs=float(entry['totalMs']),
            cpuPerApplicationMs=float(entry['totalMs'])/n,appliedWindow=n,applyHz=n/(end-begin),
            longestGapMs=max(b-a for a,b in zip(edges,edges[1:]))*1000)
    return data
def evaluate_workload(data):
    result=evaluate(data)
    # Publication deadlines alone cannot qualify the receiving workload. Keep
    # the independently audited receiver target even though CPU rows above
    # have deliberately been replaced with sender-entry observations.
    result['senderServiceTargetMet']=result['serviceTargetMet']
    result['receiverServiceTargetMet']=data['localServiceTargetMet']
    result['serviceTargetMet']=result['senderServiceTargetMet'] and result['receiverServiceTargetMet']
    if not result['serviceTargetMet']:result['decision']='HOLD'
    return result

def assess(root,aa_root=None):
    data=dataset(root);controls(data);result=evaluate_workload(data)
    result['scope']='Successful outer Encoder.EncodeNow VM calls; per-call p95 and CPU per successful EncodeNow; nested codec and synchronous Unity APIs included, GPU completion excluded'
    result['equivalenceClaim']=False
    if aa_root is not None:
        aa_data=dataset(aa_root);calibration=evaluate_workload(aa_data);result['sameProgramControl']=calibration
        if not module.control_is_stable(aa_data,calibration):
            result['decision']='INCONCLUSIVE_CONTROL_VARIATION'
            result['qualification']='Same-program A/A variability prevents qualifying a smaller A/B CPU difference; no no-regression guarantee. Separate service-target failures remain authoritative.'
    return result

if __name__=='__main__':
    root=Path(sys.argv[1])
    aa=Path(sys.argv[sys.argv.index('--aa-root')+1]) if '--aa-root' in sys.argv else None
    result=assess(root,aa)
    (root/'sender-performance-gate.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
    print(json.dumps(result,indent=2))
    if '--require-qualified' in sys.argv:raise SystemExit(module.strict_exit_code(result))
