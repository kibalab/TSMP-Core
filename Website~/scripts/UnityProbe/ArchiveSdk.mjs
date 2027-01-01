// Copy the installed SDK with its resolved dependencies into the disposable
// project once. Unity must never import or change the original validation tree.
import {cpSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const [project, sdk] = process.argv.slice(2);
const json = path => JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''));
assert.equal(readFileSync(join(project,'.tsmp-archive-project'),'utf8'),'2022.3.22f1');
const cache = join(project,'SdkCache');
mkdirSync(cache,{recursive:true});
const lock = json(join(sdk,'Packages','packages-lock.json')).dependencies;
const dependencies = {};
const entries = {};
for (const [name, record] of Object.entries(lock)) {
    if (name.startsWith('com.unity.ide.') || name.startsWith('com.kibalab.') || name === 'com.unity.nuget.newtonsoft-json') continue;
    if (record.source === 'builtin') {
        dependencies[name] = record.version;
        entries[name] = {...record, depth:0};
        continue;
    }
    const embedded = name === 'com.vrchat.worlds' || name === 'com.vrchat.base';
    assert(embedded || record.source === 'registry',name);
    const source = embedded ? join(sdk,'Packages',name) : join(sdk,'Library','PackageCache',name + '@' + record.version);
    const dest = join(cache,name);
    const packageInfo = json(join(source,'package.json'));
    assert.equal(packageInfo.name,name);
    if (!existsSync(dest)) {
        const tmp = dest + '.copy';
        cpSync(source,tmp,{recursive:true,filter:path => !path.endsWith('~')});
        renameSync(tmp,dest);
    }
    assert.equal(json(join(dest,'package.json')).version,packageInfo.version);
    const version = 'file:../SdkCache/' + name;
    dependencies[name] = version;
    entries[name] = {version,source:'local',depth:0,dependencies:packageInfo.dependencies ?? {}};
}
assert(dependencies['com.vrchat.worlds'] && dependencies['com.vrchat.base']);
writeFileSync(join(cache,'packages.json'),JSON.stringify({dependencies,entries},null,2));
console.log('Cached',Object.keys(entries).length,'local SDK and Unity packages');
