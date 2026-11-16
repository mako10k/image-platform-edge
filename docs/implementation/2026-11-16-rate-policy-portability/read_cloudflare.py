# R: Read the existing Edge deployment, settings and executable modules without logging credentials.
from pathlib import Path
from datetime import datetime, UTC
from email import policy
from email.parser import BytesParser
import hashlib,json,os
from urllib.request import Request,urlopen
from urllib.error import HTTPError

ROOT=Path(__file__).resolve().parent
ACCOUNT='aa22d9ebf49d126306d9aac2d842584d'
WORKER='image-platform-oauth-edge-staging'
BASE=f'https://api.cloudflare.com/client/v4/accounts/{ACCOUNT}/workers/scripts/{WORKER}'
result={'observed_at':datetime.now(UTC).isoformat(),'account_id':ACCOUNT,'worker':WORKER,'configuration_writes':0,'model_calls':0,'job_submissions':0,'reads':[]}
def get(suffix):
 request=Request(BASE+suffix,headers={'Authorization':'Bearer '+os.environ['CLOUDFLARE_API_TOKEN']},method='GET')
 with urlopen(request,timeout=30) as response:
  body=response.read();content_type=response.headers.get('Content-Type','')
  result['reads'].append({'path_suffix':suffix or '(script)','status':response.status,'bytes':len(body)})
  return body,content_type
try:
 raw,_=get('/deployments');deployments=json.loads(raw)['result']
 deployment=deployments.get('deployments',[{}])[0]
 result['deployment']={key:deployment.get(key) for key in ('id','source','strategy','annotations','versions','created_on')}
 raw,_=get('/settings');settings=json.loads(raw)['result']
 for binding in settings.get('bindings',[]):
  if binding.get('type')=='secret_text':
   for key in tuple(binding):
    if key not in ('name','type'):del binding[key]
 (ROOT/'baseline-settings.json').write_text(json.dumps(settings,indent=2)+'\n')
 result['bindings']=settings.get('bindings',[])
 raw,content_type=get('');modules=[]
 if 'multipart/' in content_type:
  message=BytesParser(policy=policy.default).parsebytes(('Content-Type: '+content_type+'\r\nMIME-Version: 1.0\r\n\r\n').encode()+raw)
  for part in message.iter_parts():
   name=part.get_param('name',header='content-disposition') or part.get_filename() or ''
   if name.endswith(('.js','.mjs')):
    data=part.get_payload(decode=True)
    assert isinstance(data,bytes)
    if name=='index.js':(ROOT/'baseline-index.js').write_bytes(data)
    modules.append({'name':name,'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()})
 else:
  (ROOT/'baseline-index.js').write_bytes(raw)
  modules.append({'name':'index.js','bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()})
 result['modules']=modules;result['state']='observed'
except HTTPError as error:
 result.update(state='read_failed',status=error.code)
except Exception as error:
 result.update(state='read_failed',exception_type=type(error).__name__)
(ROOT/'baseline-cloudflare.json').write_text(json.dumps(result,indent=2)+'\n')
print(json.dumps(result,indent=2))
