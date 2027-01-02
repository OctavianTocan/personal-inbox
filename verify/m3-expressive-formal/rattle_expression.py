"""Read-only lowering for the actual three side-effect-free expression bodies, not Rattle MIR.
Refuses other constructs/types/contract calls rather than asserting their meaning.
"""
import itertools, re
FNS = {'reading': ('acceptReading', [('paragraph','bool'),('bionic','bool'),('code','bool'),('colour','bool')]),
       'verdict': ('accept', [('source','bool'),('typography','bool'),('reading','bool'),('host','bool'),('components','bool'),('semantic','bool')]),
       'exact_metric': ('exactMetric', [('observed','u32'),('expected','u32')])}
def lower(source):
    text=re.sub(r'//[^\n]*', '', source)
    fn=re.compile(r'\s*#\[total\]\s*pub fn (\w+)\(([^()]*)\)\s*->\s*bool\s*ensures\s*\{\s*result\s*≡\s*specs\.(\w+)\s+([^}]+)\}\s*\{([^{}]*)\}\s*')
    defs=['from std.Bool use Bool, false, true, not, ◌&&◌, ◌||◌','from std.Path use refl, ◌≡◌','from Prim.Native.Nat use ℕ','from native.Bool use eqb','use GateSpec as specs','']
    pos=0; seen=set(); props=[]
    while m:=fn.match(text,pos):
        pos=m.end();name,signature,obligation,args,body=m.groups()
        if name not in FNS or name in seen: raise ValueError('unknown or duplicate Rattle function')
        seen.add(name); expect, params=FNS[name]; ps=dict(params); names=list(ps)
        if [tuple(x.strip() for x in part.split(':')) for part in signature.split(',')]!=params or (obligation,args.split())!=(expect,names):
            raise ValueError('Rattle signature or contract differs from audited subset: '+name)
        tokens=re.findall(r'&&|\|\||==|!|\(|\)|[A-Za-z_][A-Za-z_0-9]*',body)
        if ''.join(tokens)!=re.sub(r'\s+','',body):raise ValueError('non-expression syntax is not modeled')
        p=0; preced={'||':1,'&&':2,'==':3}
        def expr(at):
            nonlocal p
            t=tokens[p];p+=1
            if t=='(':
                out,ty=expr(0)
                if tokens[p]!=')': raise ValueError('unmatched paren')
                p+=1
            elif t=='!':
                sub,ty=expr(4)
                if ty!='bool':raise ValueError('! requires bool')
                out='(not '+sub+')'
            elif t in ps:out,ty=t,ps[t]
            else:raise ValueError('unknown input')
            while p<len(tokens) and preced.get(tokens[p],-1)>=at:
                op=tokens[p];p+=1
                other,rty=expr(preced[op]+1)
                if op=='==':
                    if (ty,rty)!=('u32','u32'):raise ValueError('only u32 comparison is modeled')
                    out='(eqb '+out+' '+other+')'
                else:
                    if (ty,rty)!=('bool','bool'):raise ValueError('Boolean connective has non-Boolean input')
                    out='('+out+' '+op+' '+other+')'
                ty='bool'
            return out,ty
        rendered,ty=expr(0)
        if p!=len(tokens) or ty!='bool':raise ValueError('incomplete Rattle expression')
        impl=name.replace('_','')+'Body'; prop=impl+'MeetsContract'; props.append(prop)
        typ=lambda x:'Bool' if x=='bool' else 'ℕ'
        defs+=['abbrev pub '+impl+' : '+' → '.join([typ(t) for _,t in params]+['Bool']),impl+' '+' '.join(names)+' = '+rendered,'',
               'pub '+prop+' : '+' '.join('('+n+' : '+typ(t)+')' for n,t in params)+' → '+impl+' '+' '.join(names)+' ≡ specs.'+obligation+' '+' '.join(names)]
        if all(t=='bool' for _,t in params):
            for args2 in itertools.product(('false','true'),repeat=len(params)):defs.append(prop+' '+' '.join(args2)+' = refl')
        else:defs.append(prop+' '+' '.join(names)+' = refl')
        defs+=['']
    if text[pos:].strip() or seen!=FNS.keys():raise ValueError('unsupported unparsed Rattle source')
    return '\n'.join(defs),props
