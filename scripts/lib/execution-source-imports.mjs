import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createRequire, isBuiltin} from 'node:module';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {parse} from '@babel/parser';

const pythonRoots=['ml/ai-painter/src','ml/ai-painter/scripts','ml/ai-painter/tests',''];

export function pythonSourceResolver(root,add){
  const stat=name=>fs.statSync(path.join(root,name),{throwIfNoEntry:false});
  function addParents(directory,source){
    for(;directory!=='.'&&directory;directory=path.posix.dirname(directory)){
      const init=directory+'/__init__.py';
      if(init!==source&&stat(init)?.isFile())add(init,null,source);
    }
  }
  return (module,from,level=0)=>{
    let prefixes=pythonRoots;
    if(level){
      let directory=path.posix.dirname(from);
      for(let depth=1;depth<level;depth++)directory=path.posix.dirname(directory);
      prefixes=[directory];
    }
    const pieces=module.split('.').filter(Boolean);
    let found;
    // Resolve each package first. A regular package owns its children; only
    // namespace packages combine directories from multiple search roots.
    for(const piece of pieces.length?pieces:['']){
      let directories=[];
      found=undefined;
      for(const prefix of prefixes){
        const stem=path.posix.join(prefix,piece);
        const init=path.posix.join(stem,'__init__.py');
        if(stat(init)?.isFile()){
          found=init;
          directories=[stem];
          break;
        }
        if(piece&&stat(stem+'.py')?.isFile()){
          found=stem+'.py';
          directories=[];
          break;
        }
        if(stat(stem)?.isDirectory())directories.push(stem);
      }
      prefixes=directories;
    }
    if(found){
      add(found,null,from);
      addParents(path.posix.dirname(found),found);
    }else{
      for(const directory of prefixes)addParents(directory,from);
    }
    // The runtime verifies external Python providers separately.
  };
}

// Syntax-only dependency extraction shared by the registered execution collectors.
// The target Python source is parsed, never imported or evaluated.
export const pythonExecutionImportAst = `import ast,json,sys
result=[]
for item in json.load(sys.stdin):
 tree=ast.parse(item['source'],filename=item['path'])
 imports=[];excluded=[]
 rule=item.get('deferredSurface') or {}
 def walk(node,scope=(),disabled=False):
  if isinstance(node,(ast.FunctionDef,ast.AsyncFunctionDef,ast.ClassDef)):
   # Decorators, arguments/defaults and class bases belong to the containing
   # execution scope. A function-body exclusion must not erase these imports.
   for field,value in ast.iter_fields(node):
    if field=='body':continue
    children=value if isinstance(value,list) else [value]
    for child in children:
     if isinstance(child,ast.AST):walk(child,scope,disabled)
   body_scope=(*scope,node.name)
   body_disabled=disabled
   if isinstance(node,(ast.FunctionDef,ast.AsyncFunctionDef)) and len(body_scope)==1:
    body_disabled=(('includeScopes' in rule and node.name not in rule['includeScopes']) or node.name in rule.get('excludeScopes',[]))
   for child in node.body:walk(child,body_scope,body_disabled)
   return
  if isinstance(node,ast.Import):
   for v in node.names:
    (excluded if disabled else imports).append({'module':v.name,'level':0,'names':[],'line':node.lineno,'scope':'.'.join(scope)})
  elif isinstance(node,ast.ImportFrom):
   entry={'module':node.module or '', 'level':node.level,'names':[v.name for v in node.names],'line':node.lineno,'scope':'.'.join(scope)}
   excluded_import=any(all(entry.get(k)==v for k,v in row.items()) for row in rule.get('excludeImports',[]))
   (excluded if disabled or excluded_import else imports).append(entry)
  elif isinstance(node,ast.Call) and isinstance(node.func,ast.Attribute) and node.func.attr=='import_module':
   if node.args and isinstance(node.args[0],ast.Constant) and isinstance(node.args[0].value,str):
    (excluded if disabled else imports).append({'module':node.args[0].value,'level':0,'names':[],'line':node.lineno,'scope':'.'.join(scope),'dynamicLiteral':True})
  elif isinstance(node,ast.Call) and isinstance(node.func,ast.Name) and node.func.id=='__import__':
   def argument(index,name,default):
    values=[k.value for k in node.keywords if k.arg==name]
    if len(node.args)>index:values.append(node.args[index])
    if len(values)>1:raise ValueError('duplicate builtin import argument: '+name)
    return values[0] if values else default
   target=argument(0,'name',None)
   if isinstance(target,ast.Constant) and isinstance(target.value,str):
    names=[];level=0
    try:
     if any(k.arg is None for k in node.keywords) or any(isinstance(a,ast.Starred) for a in node.args):raise ValueError('expanded arguments')
     names=ast.literal_eval(argument(3,'fromlist',ast.Constant(value=None)))
     if names is None:names=[]
     if not isinstance(names,(list,tuple)) or any(type(n) is not str or n=='*' for n in names):raise ValueError('fromlist')
     level=ast.literal_eval(argument(4,'level',ast.Constant(value=0)))
     if type(level) is not int or level<0:raise ValueError('level')
     context=argument(1,'globals',ast.Constant(value=None))
     if level and not ((isinstance(context,ast.Constant) and context.value is None) or
                      (isinstance(context,ast.Call) and isinstance(context.func,ast.Name) and context.func.id=='globals' and not context.args and not context.keywords)):
      raise ValueError('relative import globals')
    except (ValueError,TypeError,SyntaxError) as error:
     if not disabled:raise ValueError('unsupported builtin import arguments at '+item['path']+':'+str(node.lineno)) from error
     names=[];level=0
    (excluded if disabled else imports).append({'module':target.value,'level':level,'names':list(names),'line':node.lineno,'scope':'.'.join(scope),'dynamicLiteral':True,'builtinImport':True})
  for child in ast.iter_child_nodes(node):walk(child,scope,disabled)
 walk(tree)
 result.append({'path':item['path'],'imports':imports,'excludedLateImports':excluded})
json.dump(result,sys.stdout)
`;

function sharpRuntimeRequest(template, sourcePath) {
  assert.equal(process.platform, 'win32', 'only the registered Windows runtime is supported');
  const platform = process.platform + '-' + process.arch;
  let value = template.quasis[0].value.cooked;
  for (const [index, part] of template.expressions.entries()) {
    assert.ok(part.type === 'Identifier' && ['runtimePlatform', 'version'].includes(part.name),
      'unrecognized Sharp runtime dependency in ' + sourcePath);
    value += (part.name === 'version' ? '{version}' : platform) + template.quasis[index + 1].value.cooked;
  }
  const localBuild = value.startsWith('../src/build/Release/');
  const allowed = localBuild
    ? ['../src/build/Release/sharp-' + platform + '-{version}.node', '../src/build/Release/sharp-wasm32-{version}.node']
    : ['@img/sharp-' + platform + '/versions', '@img/sharp-libvips-' + platform + '/versions', '@img/sharp-libvips-' + platform + '/package'];
  assert.ok(allowed.includes(value), 'unrecognized Sharp runtime dependency in ' + sourcePath);
  return localBuild ? {value, sharpLocalBuild: true} : {value};
}

// Expand the pinned CommonJS provider's platform requests without loading it.
function legacySharpRequests(argument, sourcePath, tree) {
  assert.equal(process.platform, 'win32', 'registered Windows image runtime required');
  assert.ok(!process.env.npm_config_arch && !process.env.npm_config_platform && !process.env.npm_config_libc
    && !process.env.CC?.endsWith('/emcc'), 'unregistered image build-platform override');
  const platform = process.platform + '-' + process.arch;
  const allowed = {
    'node_modules/sharp/lib/sharp.js': ['../src/build/Release/sharp-' + platform + '.node',
      '../src/build/Release/sharp-wasm32.node', '@img/sharp-' + platform + '/sharp.node',
      '@img/sharp-wasm32/sharp.node', '@img/sharp-libvips-' + platform + '/package'],
    'node_modules/sharp/lib/utility.js': ['@img/sharp-' + platform + '/versions', '@img/sharp-libvips-' + platform + '/versions'],
    'node_modules/sharp/lib/libvips.js': ['@img/sharp-libvips-dev-' + platform + '/include',
      '@img/sharp-libvips-dev-' + platform + '/lib', '@img/sharp-libvips-' + platform + '/lib'],
  }[sourcePath];
  const materialize = node => {
    let value;
    if (node.type === 'StringLiteral') value = node.value;
    else {
      assert.equal(node.type, 'TemplateLiteral', 'unknown image runtime request');
      value = node.quasis[0].value.cooked;
      for (const [index, part] of node.expressions.entries()) {
        assert.ok((part.type === 'Identifier' && part.name === 'runtimePlatform')
          || (sourcePath.endsWith('/libvips.js') && part.type === 'CallExpression'
            && part.callee.type === 'Identifier' && part.callee.name === 'buildPlatformArch'
            && part.arguments.length === 0), 'unknown image platform expression');
        value += platform + node.quasis[index + 1].value.cooked;
      }
    }
    assert.ok(allowed.includes(value), 'unknown CommonJS image runtime dependency');
    return {value, sharpLegacyOptionalLocal: value.startsWith('../src/build/Release/')};
  };
  if (argument.type === 'Identifier' && argument.name === 'path' && sourcePath.endsWith('/sharp.js')) {
    const arrays = tree.program.body.flatMap(n => n.type === 'VariableDeclaration' ? n.declarations : [])
      .filter(n => n.id.type === 'Identifier' && n.id.name === 'paths');
    assert.equal(arrays.length, 1, 'one native fallback array required');
    assert.equal(arrays[0].init.type, 'ArrayExpression', 'native fallback array required');
    assert.equal(arrays[0].init.elements.length, 4, 'complete native fallback array required');
    return arrays[0].init.elements.map(materialize);
  }
  return [materialize(argument)];
}

export function nodeImports(source,{sourcePath=null,edges=false}={}){
  // The installed parser handles regular expressions, nested templates and TS
  // without evaluating any project source. Its own bytes join the closure.
  const tree=parse(source,{sourceType:'unambiguous',
    plugins:/\.(?:ts|tsx|mts|cts)$/u.test(sourcePath??'')?['typescript','jsx']:['jsx'],createImportExpressions:true});
  const imports=[];
  const sharpLoader = /^node_modules\/sharp\/dist\/(?:utility|sharp)\.(?:mjs|cjs)$/u.test(sourcePath);
  const legacySharpLoader = /^node_modules\/sharp\/lib\/(?:utility|sharp|libvips)\.js$/u.test(sourcePath);
  function visit(node,optional=false){
    if(!node || typeof node!=='object')return;
    // Node erases declaration-level type imports and exports. Inline type
    // specifiers leave the module request intact, including its side effects.
    if (node.type === 'ImportDeclaration' && node.importKind === 'type') return;
    if ((node.type === 'ExportNamedDeclaration' || node.type === 'ExportAllDeclaration')
      && node.exportKind === 'type') return;
    // Sharp's installed loader has mutually exclusive native platform cases.
    // Bind the current platform case; foreign OS binaries cannot execute here.
    if(['node_modules/sharp/dist/sharp.cjs','node_modules/sharp/dist/sharp.mjs'].includes(sourcePath) && node.type==='SwitchStatement'
      && node.discriminant.type==='Identifier' && node.discriminant.name==='runtimePlatform'){
      assert.equal(process.platform,'win32','only the registered Windows runtime is supported');
      const selected=node.cases.find(c=>c.test?.type==='StringLiteral'&&c.test.value===process.platform+'-'+process.arch);
      assert.ok(selected,'installed native image provider has no exact platform case');
      selected.consequent.forEach(child=>visit(child,optional));return;
    }
    if(node.type==='TryStatement' && node.handler){
      visit(node.block,true);visit(node.handler,optional);visit(node.finalizer,optional);return;
    }
    if(['ImportDeclaration','ExportNamedDeclaration','ExportAllDeclaration','ImportExpression'].includes(node.type)
      && node.source?.type==='StringLiteral')imports.push({start:node.start,value:node.source.value,kind:'import',optional:false});
    if (sharpLoader
      && node.type === 'CallExpression' && node.callee?.type === 'Identifier' && node.callee.name === 'require'
      && node.arguments[0]?.type !== 'StringLiteral') {
      assert.ok(node.arguments.length === 1 && node.arguments[0].type === 'TemplateLiteral',
        'unrecognized Sharp runtime dependency in ' + sourcePath);
      imports.push({start: node.start, kind: 'require', optional, ...sharpRuntimeRequest(node.arguments[0], sourcePath)});
    }
    if (legacySharpLoader && node.type === 'CallExpression' && node.callee?.type === 'Identifier'
      && node.callee.name === 'require' && node.arguments[0]?.type !== 'StringLiteral') {
      assert.equal(node.arguments.length, 1, 'one image runtime request required');
      for (const request of legacySharpRequests(node.arguments[0], sourcePath, tree))
        imports.push({start: node.start, kind: 'require', optional, ...request});
    }
    if(node.type==='CallExpression' && node.callee?.type==='Identifier'
      && ['require','requireSource'].includes(node.callee.name) && node.arguments.length===1
      && node.arguments[0].type==='StringLiteral')imports.push({start:node.start,value:node.arguments[0].value,kind:'require',optional});
    for(const [key,value]of Object.entries(node)){
      if(['loc','start','end','extra','comments','tokens'].includes(key))continue;
      if(Array.isArray(value))value.forEach(child=>visit(child,optional));else if(value&&typeof value==='object')visit(value,optional);
    }
  }
  visit(tree.program);const sorted=imports.sort((a,b)=>a.start-b.start);return edges?sorted:sorted.map(v=>v.value);
}

// The public native resolver accepts an explicit parent under this flag. Only
// specifiers and URLs cross the child boundary; no collected module is loaded.
const resolveFromParent = 'process.stdout.write(import.meta.resolve(process.argv[1], process.argv[2]))';

export function createNodeSourceCollector(root, deadline, add) {
  const packageTargets = new Map();
  return (edge, from) => {
    let specifier = edge.value;
    if (edge.sharpLocalBuild) {
      const manifest = 'node_modules/sharp/package.json';
      add(manifest, null, from);
      const provider = JSON.parse(fs.readFileSync(path.join(root, manifest), 'utf8'));
      assert.equal(provider.name, 'sharp', 'unexpected native image provider');
      assert.equal(typeof provider.version, 'string', 'invalid Sharp provider version');
      assert.match(provider.version, /^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/u, 'invalid Sharp provider version');
      specifier = specifier.replace('{version}', provider.version);
    }
    if (isBuiltin(specifier)) return;
    const remaining = deadline - Date.now();
    const deadlineMessage = `read-only source collection deadline while resolving ${specifier} in ${from}`;
    if (remaining <= 0) throw new Error(deadlineMessage);
    const parent = path.join(root, from);
    let target;
    try {
      if (edge.kind === 'require') {
        target = createRequire(parent).resolve(specifier);
      } else if (specifier.startsWith('.')) {
        const url = new URL(specifier, pathToFileURL(parent));
        target = fileURLToPath(import.meta.resolve(url.href));
      } else {
        const key = JSON.stringify([path.dirname(parent), specifier]);
        if (!packageTargets.has(key)) {
          const url = execFileSync(process.execPath, [
            '--experimental-import-meta-resolve', '--input-type=module',
            '--eval', resolveFromParent, '--', specifier, pathToFileURL(parent).href,
          ], { encoding: 'utf8', timeout: remaining,
            windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
          packageTargets.set(key, fileURLToPath(url));
        }
        target = packageTargets.get(key);
      }
      // ESM resolution can return a file URL for a missing relative path.
      if (!fs.statSync(target).isFile()) throw new Error('expected a file');
    } catch (error) {
      if (error.code === 'ETIMEDOUT') throw new Error(deadlineMessage, { cause: error });
      if ((edge.sharpLocalBuild || edge.sharpLegacyOptionalLocal) && edge.optional && ['MODULE_NOT_FOUND','ENOENT'].includes(error.code)
        && !fs.lstatSync(path.resolve(path.dirname(parent), specifier), {throwIfNoEntry:false})) return;
      if (edge.optional && edge.kind === 'require' && !specifier.startsWith('.') && error.code === 'MODULE_NOT_FOUND') return;
      throw new Error('unresolved static execution dependency '+specifier+' in '+from, { cause: error });
    }
    const relative = path.relative(root, target).split(path.sep).join('/');
    assert.ok(relative && !relative.startsWith('../') && !path.isAbsolute(relative), 'dependency outside registered project');
    add(relative, null, from);
    if (specifier.startsWith('.')) return;
    const parts = specifier.split('/');
    const packageName = specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
    for (let directory = path.dirname(target); directory.startsWith(root+path.sep); directory = path.dirname(directory)) {
      const metadata = path.join(directory, 'package.json');
      if (fs.existsSync(metadata) && JSON.parse(fs.readFileSync(metadata, 'utf8')).name === packageName) {
        add(path.relative(root, metadata).split(path.sep).join('/'), null, from);
        return;
      }
    }
    throw new Error('actual provider package manifest missing: '+specifier);
  };
}
