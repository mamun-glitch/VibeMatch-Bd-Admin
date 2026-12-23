"""Opt-in browser smoke test; requires Python Playwright and Chromium."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import tempfile, subprocess, os, socket, time, urllib.request, shutil
root=Path(__file__).resolve().parents[1]
with socket.socket() as probe:
    probe.bind(('127.0.0.1',0));port=probe.getsockname()[1]
with tempfile.TemporaryDirectory() as data:
    env=dict(os.environ,NODE_ENV='production',PORT=str(port),DATA_DIR=data,VISITOR_SESSION_SECRET='experience-test-session-only-9876543210',ADMIN_ALLOWED_EMAILS='test@example.invalid',COUNTRY_IP_LOOKUP='false',LOCAL_SELFIE_SCREEN='false')
    server=subprocess.Popen(['node',str(root/'server.js')],cwd=root,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
        url=f'http://127.0.0.1:{port}'
        for i in range(100):
            try:
                urllib.request.urlopen(url+'/api/health',timeout=1).close();break
            except Exception: time.sleep(.1)
        else: raise RuntimeError('server not ready')
        with sync_playwright() as p:
            chromium=shutil.which('chromium') or shutil.which('google-chrome')
            browser=p.chromium.launch(**({'executable_path':chromium} if chromium else {}),headless=True,args=['--no-sandbox'])
            page=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
            errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            page.goto(url)
            page.get_by_role('button',name='Settings').click()
            dialog=page.get_by_role('dialog',name='Settings')
            dialog.get_by_role('button',name='Light').click()
            assert page.locator('html').get_attribute('data-vibe-theme')=='light'
            assert page.locator('html').evaluate("(el)=>getComputedStyle(el).getPropertyValue('--color-canvas').trim()")=='#f4f8f6'
            dialog.locator('select').select_option('bn')
            translated=page.get_by_role('dialog',name='সেটিংস')
            translated.get_by_role('checkbox').check()
            assert translated.get_by_text('সাউন্ড ইফেক্ট').is_visible()
            translated.get_by_role('button',name='বন্ধ করুন').click()
            assert 'অপরিচিত হিসেবে পরিচয়।' in page.locator('.vm-hero-copy h1').inner_text()
            assert page.locator('html').get_attribute('lang')=='bn'
            assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth')
            page.reload()
            page.get_by_role('button',name='সেটিংস').click()
            translated=page.get_by_role('dialog',name='সেটিংস')
            assert translated.get_by_role('checkbox').is_checked()
            assert page.locator('html').get_attribute('data-vibe-theme')=='light'
            translated.get_by_role('button',name='ডার্ক').click()
            translated.locator('select').select_option('en')
            page.get_by_role('dialog',name='Settings').get_by_role('button',name='Close').click()
            assert page.locator('html').get_attribute('data-vibe-theme')=='dark'
            assert 'Meet as strangers.' in page.locator('.vm-hero-copy h1').inner_text()
            assert not errors,errors
            browser.close()
            print('PASS: mobile-width Chromium language, light/dark CSS, settings dialog, sound preference and reload persistence.')
    finally:
        server.terminate()
        try: server.wait(timeout=5)
        except subprocess.TimeoutExpired: server.kill();server.wait()
