from playwright.sync_api import sync_playwright,expect
import os
from fe6h_global import verify_directory
root='http://127.0.0.1:38472'
now='2026-12-21T00:00:00Z'
rooms=[dict(id=str(i),roomId="room_"+str(i),code="LP-TEST"+str(i),status="DISPUTED" if i==1 else "COMPLETED" if i==2 else "AWAITING_RESOLUTION",title="Kiểm tra đối chiếu "+str(i),createdAt=now,invitedAt=None) for i in range(1,24)]
role='ADMIN'
requests=[]
def handle(route):
 req=route.request
 url=req.url
 if url.endswith('/identity'): data=dict(principalId="demo",accessLevel=role)
 elif url.endswith('/all'):
  requests.append(role)
  data=rooms
 elif '/observer/disputes/room_' in url:
  cmd=req.post_data_json
  r=rooms[int(cmd['id'])-1]
  data=dict(ok=True)
  if cmd['action']=='READ':
   data=dict(info=dict(**r,accepted=2,amount='1',description='Test'),items=[],dispute=None,events=[dict(kind='JOIN',at=now,id='1')],more=False)
 else: data=[]
 route.fulfill(json=data)
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
 page=browser.new_page(viewport={'width':1280,'height':850})
 page.route('**/api/v1/**',handle)
 errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_default_timeout(12000)
 page.goto(root+'/admin')
 def btn(name):return page.get_by_role('button',name=name)
 expect(page.get_by_text('Phòng mới tạo')).to_be_visible(timeout=15000)
 btn('Đã hoàn tất').click()
 expect(page.get_by_label('Trạng thái phòng')).to_have_value('COMPLETED')
 expect(btn('Vào quan sát')).to_have_count(1)
 btn('Tất cả phòng').click()
 expect(btn('Vào quan sát')).to_have_count(10)
 btn('Trang sau').click()
 expect(page.get_by_text('Trang 2 / 3')).to_be_visible()
 page.get_by_label('Tìm phòng quan sát').fill('doi chieu 23')
 expect(btn('Vào quan sát')).to_have_count(1)
 btn('Tổng quan').click()
 verify_directory(page)
 expect(btn("Vào quan sát")).to_have_count(1)
 assert not errors, errors
 role='USER'
 n=len(requests)
 page.goto(root+'/admin')
 expect(page.get_by_text("Phiên hiện tại không có quyền quan sát.")).to_be_visible()
 assert len(requests)==n
 browser.close()
 print("PASS FE7 admin dashboard, 23 fixtures, filters, pagination, observer, role gate")
