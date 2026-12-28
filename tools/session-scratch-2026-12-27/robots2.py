import json,re,subprocess
from concurrent.futures import ThreadPoolExecutor
L=json.load(open('/Volumes/egypt-fix-ram/set43/schema/closed-sites.json'))['sites']
def get(u):
    r=subprocess.run(['curl','-sL','-m','20','-A','islam.museum research (https://islam.museum)','-w','\n[%{http_code}]',u],capture_output=True,text=True,errors='replace').stdout
    return r[:-6],r[-4:-1]
def f(row):
    h=row[0]
    t,c=get(f'https://{h}/robots.txt')
    if c=='000': t,c=get(f'https://www.{h}/robots.txt')
    if c!='200' or '<html' in t.lower(): return f'{h}: [{c}] no readable file | list: {row[1]}'
    groups=[];ag=[];ru=[]
    for l in t.splitlines():
        l=l.split('#')[0].strip()
        if ':' not in l: continue
        k,v=[x.strip() for x in l.split(':',1)];k=k.lower()
        if k=='user-agent':
            if ru: groups.append((ag,ru));ag,ru=[],[]
            ag.append(v.lower())
        elif k in('disallow','allow','crawl-delay','content-signal'): ru.append((k,v))
    groups.append((ag,ru))
    out=[]
    for a in ['claudebot','claude-user','claude-web','anthropic-ai','*']:
        rr=[r for ag,ru in groups if a in ag for r in ru]
        if any(a in ag for ag,_ in groups): out.append(a+('=CLOSED' if ('disallow','/') in rr else f'=open({sum(k=="disallow" and v!="" for k,v in rr)})'))
    sig=' '.join(sorted({v for _,ru in groups for k,v in ru if k=='content-signal'}))
    com=' TERMS' if re.search(r'(?i)#.*(prohibit|written permission|text and data mining|not permitted)',t) else ''
    return f'{h}: {" ".join(out)} {sig}{com}'
with ThreadPoolExecutor(12) as p:
    R=list(p.map(f,L))
print('\n'.join(r for r in R if '=CLOSED' not in r)); print('---closed by rule:',sum('=CLOSED' in r for r in R)); print('\n'.join(r for r in R if '=CLOSED' in r and 'claudebot=CLOSED' not in r and '*=CLOSED' not in r))
