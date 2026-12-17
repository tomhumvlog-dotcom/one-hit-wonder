import tokenize
f=open('build_report.py',encoding='utf-8')
st=[]
pairs={')':'(',']':'[','}':'{'}
try:
 tokens=tokenize.generate_tokens(f.readline)
 for t in tokens:
  if t.type != tokenize.OP: continue
  if t.string in '([{': st.append((t.string,t.start[0]))
  elif t.string in ')]}':
   if st and st[-1][0] == pairs[t.string]: st.pop()
   else: print('mismatch',t.string,t.start,st[-8:]); break
  if t.type == tokenize.OP and t.string in ')]}':
   if t.start[0] in (200,201,259,260,312,313): print(t.start[0], t.string, st[-6:])
except tokenize.TokenError as e:
 print(e,st[-20:])
print('remaining',st[-50:])
