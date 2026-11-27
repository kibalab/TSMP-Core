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
root=Path(sys.argv[1]);data=dataset(root);controls(data);result=evaluate(data)
result['scope']='Successful outer Encoder.EncodeNow VM calls; per-call p95 and CPU per successful EncodeNow; nested codec and synchronous Unity APIs included, GPU completion excluded'
result['equivalenceClaim']=False
if '--aa-root' in sys.argv:
    aa=Path(sys.argv[sys.argv.index('--aa-root')+1]);aa_data=dataset(aa);calibration=evaluate(aa_data);result['sameProgramControl']=calibration
    if not module.control_is_stable(aa_data,calibration):
        result['decision']='INCONCLUSIVE_CONTROL_VARIATION'
        result['qualification']='Same-program A/A variability prevents qualifying a smaller A/B CPU difference; no no-regression guarantee.'
(root/'sender-performance-gate.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
print(json.dumps(result,indent=2))
