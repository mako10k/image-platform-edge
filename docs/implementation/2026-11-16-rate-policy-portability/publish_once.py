# R: Execute the authorized same-Worker publication once and read back code/settings identity.
from pathlib import Path
from datetime import datetime, UTC
from email import policy as email_policy
from email.parser import BytesParser
from urllib.request import Request, urlopen
from urllib.error import HTTPError
import copy,hashlib,json,os,shutil,subprocess,sys

ROOT=Path(__file__).resolve().parent
REPO=ROOT.parents[2]
API=Path('/home/katsumata-m/.codex/worktrees/semantic-quality-20261112/image')
PARENT=API/'docs/implementation/2026-11-16-rate-portability-recovery/parent'
BASE='https://api.cloudflare.com/client/v4/accounts/aa22d9ebf49d126306d9aac2d842584d/workers/scripts/image-platform-oauth-edge-staging'
def digest(data):return hashlib.sha256(data).hexdigest()
def load(name):return json.loads((ROOT/name).read_text())
def save(name,value):(ROOT/name).write_text(json.dumps(value,indent=2)+'\n')
def normalize(value):
 value=copy.deepcopy(value)
 value.get('annotations',{}).pop('workers/triggered_by',None)
 return value

def metadata(settings):
 value=copy.deepcopy(settings)
 value['bindings']=[binding for binding in value['bindings'] if binding['type']!='secret_text']
 value.get('annotations',{}).pop('workers/triggered_by',None)
 value.update(main_module='index.js',keep_bindings=['secret_text'])
 return value

def prepare():
 baseline=load('baseline-settings.json')
 expected=copy.deepcopy(baseline)
 assembled=json.loads((REPO/'wrangler.jsonc').read_text())
 binding=next(binding for binding in assembled['ratelimits'] if binding['name']=='RATE_LIMITER')
 target=next(binding for binding in expected['bindings'] if binding['name']=='RATE_LIMITER')
 target['simple']=binding['simple']
 save('primary-settings.json',expected);save('primary-metadata.json',metadata(expected))
 save('fallback-metadata.json',metadata(expected))
 candidate={'account_id':'aa22d9ebf49d126306d9aac2d842584d','worker':'image-platform-oauth-edge-staging','public_origin':'https://api-staging.image.mk10.org','source_commit':subprocess.check_output(['git','rev-parse','HEAD'],cwd=REPO,text=True).strip(),'source_manifest_sha256':digest((ROOT/'source-manifest.json').read_bytes()),'candidate_sha256':digest((ROOT/'candidate-index.js').read_bytes()),'baseline_sha256':digest((ROOT/'baseline-index.js').read_bytes()),'baseline_version':'854e3d9c-2f54-4409-8eab-75b9bea88a0d','rate':binding['simple'],'maximum_script_uploads':1,'maximum_confirmed_failure_restorations':1,'fallback_mode':'code-only restore cdfd; retain authorized rate120/60; notification absent and consumer-followup pending','secret_changes':0,'route_dns_writes':0,'oauth_writes':0,'model_calls':0,'job_submissions':0,'database_writes':0,'browser_GET_owner':'/root/library_upload','browser_GET_maximum':1,'parent_request':str(PARENT/'request.json'),'parent_readiness':str(PARENT/'readiness.json'),'checker':str(API/'scripts/check_release_readiness.py')}
 save('candidate.json',candidate)
 print(json.dumps(candidate,indent=2))

def get(suffix):
 request=Request(BASE+suffix,headers={'Authorization':'Bearer '+os.environ['CLOUDFLARE_API_TOKEN']},method='GET')
 with urlopen(request,timeout=30) as response:return response.read(),response.headers.get('Content-Type','')
def snapshot(label):
 deployment=json.loads(get('/deployments')[0])['result']['deployments'][0]
 settings=json.loads(get('/settings')[0])['result']
 for binding in settings['bindings']:
  if binding['type']=='secret_text':
   for key in tuple(binding):
    if key not in ('name','type'):del binding[key]
 raw,content_type=get('')
 if 'multipart/' in content_type:
  message=BytesParser(policy=email_policy.default).parsebytes(('Content-Type: '+content_type+'\r\nMIME-Version:1.0\r\n\r\n').encode()+raw)
  parts=[part for part in message.iter_parts() if part.get_param('name',header='content-disposition')=='index.js']
  assert len(parts)==1
  code=parts[0].get_payload(decode=True)
 else:code=raw
 assert isinstance(code,bytes)
 result={'observed_at':datetime.now(UTC).isoformat(),'versions':deployment['versions'],'module_sha256':digest(code),'settings':settings,'writes':0}
 save(label+'.json',result)
 return result

def execute(mode):
 fallback=mode=='fallback';candidate=load('candidate.json')
 request_path=ROOT/'authorized-request.json' if fallback else PARENT/'request.json'
 readiness_path=ROOT/'authorized-readiness.json' if fallback else PARENT/'readiness.json'
 check=subprocess.run([sys.executable,str(API/'scripts/check_release_readiness.py'),str(request_path),str(readiness_path)],capture_output=True,text=True)
 save(mode+'-readiness-check.json',{'exit_code':check.returncode,'stdout':check.stdout,'stderr':check.stderr})
 assert check.returncode==0
 assert json.loads(check.stdout)['ready'] is True
 if not fallback:
  shutil.copyfile(request_path,ROOT/'authorized-request.json');shutil.copyfile(readiness_path,ROOT/'authorized-readiness.json')
 expected_before=load('primary-settings.json') if fallback else load('baseline-settings.json')
 expected_sha=candidate['candidate_sha256'] if fallback else candidate['baseline_sha256']
 before=snapshot(mode+'-before')
 assert before['module_sha256']==expected_sha
 assert normalize(before['settings'])==normalize(expected_before)
 if not fallback:assert before['versions']==[{'version_id':candidate['baseline_version'],'percentage':100}]
 code=(ROOT/('baseline-index.js' if fallback else 'candidate-index.js')).read_bytes()
 expected_code=candidate['baseline_sha256'] if fallback else candidate['candidate_sha256']
 assert digest(code)==expected_code
 meta=load('fallback-metadata.json' if fallback else 'primary-metadata.json')
 boundary='image-rate-policy-20261116-'+mode
 body=(f'--{boundary}\r\nContent-Disposition: form-data; name="metadata"\r\nContent-Type: application/json\r\n\r\n'.encode()+json.dumps(meta,separators=(',',':')).encode()+f'\r\n--{boundary}\r\nContent-Disposition: form-data; name="index.js"; filename="index.js"\r\nContent-Type: application/javascript+module\r\n\r\n'.encode()+code+f'\r\n--{boundary}--\r\n'.encode())
 marker=ROOT/(mode+'-started.json')
 with marker.open('x') as file:json.dump({'started_at':datetime.now(UTC).isoformat(),'source_sha256':expected_code,'metadata_sha256':digest(json.dumps(meta,sort_keys=True).encode()),'maximum_writes':1},file)
 result={'started_at':datetime.now(UTC).isoformat(),'mode':mode,'script_upload_attempts':1,'source_sha256':expected_code,'state':'write_started'}
 save(mode+'-result.json',result)
 try:
  request=Request(BASE,data=body,method='PUT',headers={'Authorization':'Bearer '+os.environ['CLOUDFLARE_API_TOKEN'],'Content-Type':'multipart/form-data; boundary='+boundary})
  with urlopen(request,timeout=90) as response:
   reply=json.loads(response.read());result['http_status']=response.status;result['success']=reply.get('success')
   result['api_result']={key:reply.get('result',{}).get(key) for key in ('id','deployment_id','startup_time_ms')}
  assert result['success'] is True
  after=snapshot(mode+'-after')
  expected_settings=load('primary-settings.json')
  result['code_verified']=after['module_sha256']==expected_code
  result['settings_verified']=normalize(after['settings'])==normalize(expected_settings)
  result['versions']=after['versions']
  result['active_version_verified']=len(after['versions'])==1 and after['versions'][0]['percentage']==100
  result['verified']=all(result[key] for key in ('code_verified','settings_verified','active_version_verified'))
  result['state']='cloudflare_verified_browser_pending' if result['verified'] else 'readback_mismatch_no_repeat'
 except HTTPError as error:
  result.update(state='http_failure_no_repeat',http_status=error.code)
 except Exception as error:
  result.update(state='unknown_or_failed_no_repeat',exception_type=type(error).__name__)
 finally:
  result['finished_at']=datetime.now(UTC).isoformat();save(mode+'-result.json',result)
 print(json.dumps(result,indent=2))
 if not result.get('verified'):raise SystemExit(1)

if __name__=='__main__':
 assert len(sys.argv)==2 and sys.argv[1] in ('prepare','primary','fallback')
 if sys.argv[1]=='prepare':prepare()
 else:execute(sys.argv[1])
