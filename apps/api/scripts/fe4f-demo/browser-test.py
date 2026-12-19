import json
import os
import sys
from playwright.sync_api import sync_playwright, expect

cfg = json.load(sys.stdin)
width = cfg['width']
errors = []

def login(page, role):
    page.fill('#code', 'Local code '+role+' '+cfg['codes'][role])
    page.click('#login button')
    expect(page.locator('#count')).to_have_text('3 / 3')
    expect(page.locator('#role')).to_have_text('Chỉ quan sát' if role == 'Observer' else 'Admin '+role)

def select(page, file):
    page.click('[data-id='+file+']')
    expect(page.locator('#detail strong')).to_have_text('Hồ sơ '+file)
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')

def action(page, name):
    page.click('[data-action='+name+']')

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None)
    context = browser.new_context(viewport={'width':width,'height':820})
    a,b,o = [context.new_page() for _ in range(3)]
    for page in [a,b,o]:
        page.set_default_timeout(6000)
        page.on('pageerror',lambda error: errors.append(str(error)))
        page.goto(cfg['url'])
    a.fill('#code','bad')
    a.click('#login button')
    expect(a.locator('#message')).to_contain_text('định dạng')
    a.fill('#code','0'*48)
    a.click('#login button')
    expect(a.locator('#message')).to_contain_text('hết hạn')
    for page,role in [(a,'A'),(b,'B'),(o,'Observer')]:
        login(page,role)
        select(page,'F01')
        assert page.evaluate('!localStorage.length && !sessionStorage.length')
    expect(o.locator('#actions button')).to_have_count(0)
    action(a,'OPEN')
    expect(a.locator('#detail')).to_contain_text('không thể tự')
    expect(a.locator('#actions button')).to_have_count(0)
    action(b,'OPEN')
    expect(b.locator('#message')).to_contain_text('đã thay đổi')
    b.click('#refresh')
    expect(b.locator('#actions button')).to_have_count(2)
    calls = []
    def lose_result(route):
        calls.append(route.request.method)
        assert route.fetch().status == 201
        route.abort()
    b.route('**/F01/MATCH',lose_result)
    action(b,'MATCH')
    expect(b.locator('#message')).to_contain_text('Không nhận')
    b.click('#refresh')
    expect(b.locator('#detail li')).to_have_count(2)
    expect(b.locator('#detail .badge')).to_have_text('Đã đối chiếu')
    assert calls == ['POST']
    o.click('#refresh')
    expect(o.locator('#detail li')).to_have_count(2)
    expect(o.locator('#actions button')).to_have_count(0)
    select(b,'F02')
    action(b,'OPEN')
    expect(b.locator('#detail')).to_contain_text('không thể tự')
    select(a,'F02')
    action(a,'FLAG')
    expect(a.locator('#detail .badge')).to_have_text('Cần xem lại')
    select(a,'F03')
    expect(a.locator('#actions button')).to_have_count(0)
    expect(a.locator('#stats b')).to_have_text(['3','0','0','1','1','1'])
    a.select_option('#filter','FLAGGED')
    expect(a.locator('#count')).to_have_text('1 / 3')
    a.fill('#search','room-a')
    expect(a.locator('#count')).to_have_text('0 / 3')
    a.select_option('#filter','')
    expect(a.locator('[data-id=F01]')).to_be_visible()
    a.route('**/demo/files',lambda route: route.fulfill(status=503,body='{}'),times=1)
    a.click('#refresh')
    expect(a.locator('#message')).to_contain_text('Chưa xác minh')
    a.click('#refresh')
    expect(a.locator('#count')).to_have_text('1 / 3')
    o.route('**/demo/files',lambda route: route.fulfill(status=401,body='{}'),times=1)
    o.click('#refresh')
    expect(o.locator('#login')).to_be_visible()
    expect(o.locator('#detail')).to_be_empty()
    b.click('#exit')
    expect(b.locator('#login')).to_be_visible()
    expect(b.locator('#list')).to_be_empty()
    assert not errors,errors
    browser.close()
    print(f'PASS {width}px: roles, stale requests, lost response, filters, history, 503/401 and tab exit')
