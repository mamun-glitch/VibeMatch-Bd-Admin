"""Browser regression test for desktop/mobile visitor notification dismissal."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json, os, shutil, socket, subprocess, tempfile, time, urllib.request

root=Path(__file__).resolve().parents[1]
notice_id='notice_browser_top'
popup_id='notice_browser_popup'
warning_id='notice_browser_warning'
reward_id='notice_browser_reward'
base_notices=[
    {'id':notice_id,'kind':'message','placement':'top','title':'Desktop admin message','text':'Top notification','createdAt':'2026-12-24T00:00:00.000Z'},
    {'id':popup_id,'kind':'message','placement':'popup','title':'Desktop popup message','text':'Popup notification','createdAt':'2026-12-24T00:00:00.000Z'},
    {'id':reward_id,'kind':'reward','placement':'top','title':'Positive feedback reward','text':'Reward notification','delta':3,'score':53,'createdAt':'2026-12-24T00:00:00.000Z'},
]
notices=list(base_notices)
warning_notice={'id':warning_id,'kind':'warning','placement':'top','title':'Safety warning','text':'Manual acknowledgment required','createdAt':'2026-12-24T00:00:00.000Z'}
profile={
    'visitorId':'notice-browser-visitor','displayHandle':'Browser Test','gender':'prefer_not_to_say',
    'country':{'code':'BD','name':'Bangladesh','source':'fallback'},'verified':False,'verifiedAt':None,
    'verificationStatus':'pending','verificationReason':None,'provisionalChatAllowed':False,
    'reuploadKeepsText':False,'trustScore':50,'voiceAvailable':True,'videoAvailable':True,
    'online':True,'banned':False,'bannedUntil':None,'banReason':None,'warningCount':0,'violationCount':0,
}

def fulfill(route,payload,status=200):
    route.fulfill(status=status,content_type='application/json',body=json.dumps(payload))

def run_viewport(browser,width,height,is_mobile):
    notices[:] = base_notices
    context=browser.new_context(viewport={'width':width,'height':height},is_mobile=is_mobile,has_touch=is_mobile)
    page=context.new_page()
    errors=[];dismissed=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.route('**/api/session/bootstrap',lambda route:fulfill(route,{
        'profile':profile,'friends':[],'wsTicket':'browser-test-ticket','maintenanceMode':False,'welcomeNotice':'',
    }))
    page.route('**/api/notices',lambda route:fulfill(route,{'notices':notices}))
    page.route('**/api/notices/dismiss',lambda route:(
        dismissed.append(route.request.post_data_json['id']) or fulfill(route,{'ok':True})
    ))
    page.route('**/api/support/messages',lambda route:fulfill(route,{'messages':[]}))
    root_response=page.goto('http://127.0.0.1:'+str(port))
    assert 'no-store' in root_response.headers['cache-control']
    asset_src=page.locator('script[type="module"][src]').get_attribute('src')
    asset_response=page.request.get('http://127.0.0.1:'+str(port)+asset_src)
    assert 'immutable' in asset_response.headers['cache-control']
    top=page.locator(f'[data-display-id="{notice_id}"]')
    popup=page.locator(f'[data-display-id="{popup_id}"]')
    reward=page.locator(f'[data-display-id="{reward_id}"]')
    top.wait_for(state='visible')
    popup.wait_for(state='visible')
    assert reward.count()==0
    page.evaluate("""()=>{
      const overlay=document.createElement('div');
      overlay.id='desktop-stack-overlay';
      overlay.style.cssText='position:fixed;inset:0;z-index:120;pointer-events:auto';
      document.body.appendChild(overlay);
    }""")

    cross=top.get_by_role('button',name='Dismiss notification')
    dismiss=popup.get_by_role('button',name='Dismiss',exact=True)
    for button in (cross,dismiss):
        assert button.evaluate('(el)=>getComputedStyle(el.closest(".vm-notice")).zIndex')=='130'
        assert button.evaluate('(el)=>getComputedStyle(el).pointerEvents')!='none'
        assert button.evaluate('(el)=>{const r=el.getBoundingClientRect(),e=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return e===el||el.contains(e)}')

    (cross.tap if is_mobile else cross.click)()
    assert top.count()==0
    assert popup.is_visible()
    assert dismissed==[notice_id]
    (dismiss.tap if is_mobile else dismiss.click)()
    assert popup.count()==0
    assert dismissed==[notice_id,popup_id]

    # A poll must not resurrect either locally dismissed notice.
    page.wait_for_timeout(12500)
    assert top.count()==0 and popup.count()==0
    assert not errors,errors

    # Verify the independent 5-second timer with a fresh notice.
    page.evaluate('(id)=>localStorage.removeItem("vibematch:notice-dismissals:notice-browser-visitor")')
    page.reload()
    top.wait_for(state='visible')
    page.wait_for_timeout(5100)
    assert top.count()==0
    assert notice_id in dismissed
    assert not errors,errors

    # Safety warnings stay visible until manually acknowledged.
    notices[:] = [warning_notice]
    page.reload()
    warning=page.locator(f'[data-display-id="{warning_id}"]')
    warning.wait_for(state='visible')
    page.wait_for_timeout(5100)
    assert warning.is_visible()
    acknowledge=warning.get_by_role('button',name='Acknowledge',exact=True)
    (acknowledge.tap if is_mobile else acknowledge.click)()
    assert warning.count()==0
    assert warning_id in dismissed
    assert not errors,errors
    context.close()

with socket.socket() as probe:
    probe.bind(('127.0.0.1',0));port=probe.getsockname()[1]
with tempfile.TemporaryDirectory() as data:
    env=dict(os.environ,NODE_ENV='production',PORT=str(port),DATA_DIR=data,
             VISITOR_SESSION_SECRET='notice-browser-test-session-only-9876543210',
             ADMIN_ALLOWED_EMAILS='test@example.invalid',COUNTRY_IP_LOOKUP='false',
             LOCAL_SELFIE_SCREEN='false')
    server=subprocess.Popen(['node',str(root/'server.js')],cwd=root,env=env,
                            stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
        for _ in range(100):
            try:
                urllib.request.urlopen(f'http://127.0.0.1:{port}/api/health',timeout=1).close()
                break
            except Exception:
                time.sleep(.1)
        else:
            raise RuntimeError('server not ready')
        with sync_playwright() as p:
            chromium=shutil.which('chromium') or shutil.which('google-chrome')
            browser=p.chromium.launch(**({'executable_path':chromium} if chromium else {}),
                                      headless=True,args=['--no-sandbox'])
            run_viewport(browser,1280,720,False)
            run_viewport(browser,390,844,True)
            browser.close()
            print('PASS: desktop mouse and mobile touch hit-testing, cross/dismiss state updates, 5-second timer, polling suppression and no browser errors.')
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except subprocess.TimeoutExpired:
            server.kill();server.wait()
