from playwright.sync_api import sync_playwright,expect
import os
from fe6h_global import verify_directory
root='http://127.0.0.1:'+str(int(os.getenv('FE7_PORT','38472')))
now='2026-12-21T00:00:00Z'
rooms=[dict(id=str(i),roomId="room_"+str(i),code="LP-TEST"+str(i),status="DISPUTED" if i==1 else "COMPLETED" if i==2 else "AWAITING_RESOLUTION",title="Kiểm tra đối chiếu "+str(i),createdAt=now,invitedAt=None) for i in range(1,24)]
role='ADMIN'
requests=[]
mode='normal'
reviewed=False
def handle(route):
 global reviewed
 req=route.request
 url=req.url
 if url.endswith('/identity'): data=dict(principalId="demo",accessLevel=role)
 elif url.endswith('/admin/security'): data=dict(verified=True,role="SECURITY",sessions=[dict(id="fixture",current=True,started=now,expires=now)],events=[])
 elif url.endswith('/admin/security/soc/review'):
  assert req.method=="POST" and req.post_data_json=={"id":"8"}
  reviewed=True
  data=dict(reviewed=True)
 elif url.endswith('/admin/security/soc'):
  alert=dict(id="8",signal="REPEATED",tag="0123456789abcdef",device="MOBILE",at=now,reviewed=now if reviewed else None,mine=reviewed)
  data=dict(traffic=dict(total=36,denied=3,errors=0),alerts=[alert],recent=[])
 elif url.endswith('/all'):
  requests.append(role)
  if mode=='offline': return route.fulfill(status=503,json={})
  data=[] if mode=='empty' else rooms
 elif '/observer/disputes/room_' in url:
  cmd=req.post_data_json
  r=rooms[int(cmd['id'])-1]
  data=dict(ok=True)
  if cmd['action']=='READ':
   data=dict(canReview=True,info=dict(**r,accepted=2,amount='1',description='Test'),items=[],dispute=None,events=[dict(kind='JOIN',at=now,id='1')],more=False)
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
 for mode, label in [('offline','Không tải được danh sách.'),('empty','Chưa có phòng.'),('normal','Phòng mới tạo')]:
  btn('Tải lại danh sách').click()
  expect(page.get_by_text(label,exact=False)).to_be_visible()
  if mode!='normal': expect(btn('Vào quan sát')).to_have_count(0)
 expect(btn('Vào quan sát')).to_have_count(5)
 for label in ("Danh sách", "Thẻ phòng"):
  toggle = page.get_by_role("button",name=label,exact=True)
  toggle.click()
  expect(toggle).to_have_attribute("aria-pressed","true")
  expect(btn("Vào quan sát")).to_have_count(5)
 page.get_by_role("button",name="Lọc theo Đã hoàn tất",exact=True).click()
 expect(page.get_by_label('Trạng thái phòng')).to_have_value('COMPLETED')
 expect(btn('Vào quan sát')).to_have_count(1)
 btn('Tất cả phòng').click()
 expect(btn('Vào quan sát')).to_have_count(10)
 btn('Trang sau').click()
 expect(page.get_by_text('Trang 2 / 3')).to_be_visible()
 page.get_by_label('Tìm phòng quan sát').fill('23 DOI CHIEU')
 expect(btn('Vào quan sát')).to_have_count(1)
 btn('Tổng quan').click()
 verify_directory(page)
 expect(btn("Vào quan sát")).to_have_count(1)
 for width in (1280,375):
  page.set_viewport_size(dict(width=width,height=820))
  def open_report(name):
   btn(name).click()
   expect(page.get_by_role("heading",name=name,exact=True)).to_be_visible()
   expect(page.get_by_text("Dữ liệu mô phỏng",exact=False)).to_be_visible()
   assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (width,name)
  open_report("Dòng tiền")
  for amount in ("138.200.000 ₫","900.000 ₫","100.000 ₫"):
   expect(page.get_by_text(amount,exact=True).first).to_be_visible()
  for label,count in [("Xuất CSV phí",8),("Xuất CSV cả kỳ",20)]:
   with page.expect_download() as file:
    btn(label).click()
   assert len(file.value.path().read_text(encoding="utf-8-sig").splitlines())==count
  page.get_by_label("Từ ngày").fill("2026-12-19")
  expect(page.get_by_text("Chọn đủ hai ngày theo thứ tự thời gian.")).to_be_visible()
  page.get_by_label("Đến ngày").fill("2026-12-21")
  expect(page.get_by_text("Không có dữ liệu trong kỳ.")).to_be_visible()
  btn("Cả tuần mẫu").click()
  expect(page.locator("details")).to_have_count(19)
  open_report("Phòng chờ thanh toán")
  expect(page.locator("details")).to_have_count(6)
  page.get_by_label("Nhóm báo cáo").select_option(label="Cần xem xét")
  expect(page.locator("details")).to_have_count(1)
  btn("Xóa lọc").click()
  page.get_by_label("Tìm trong báo cáo").fill("DEMO-003")
  expect(page.locator("details")).to_have_count(1)
  page.locator("summary").click()
  expect(page.get_by_text("Giá trị mẫu 1.800.000 ₫")).to_be_visible()
  open_report("Lưu lượng")
  btn("Yêu cầu HTTP").click()
  expect(page.get_by_text("23.200",exact=True)).to_be_visible()
  reviewed=False
  btn("Security / SOC").click()
  expect(page.get_by_text("3 lần xác thực sai liên tiếp")).to_be_visible()
  btn("Xác nhận đã xem").click()
  expect(page.get_by_text("Bạn đã xem ·",exact=False)).to_be_visible()
  expect(page.get_by_text("Phiên hiện tại",exact=True)).to_be_visible()
  expect(page.get_by_text("Chưa có sự kiện.")).to_be_visible()
  open_report("Nhật ký")
  expect(page.locator("details")).to_have_count(8)
  page.get_by_label("Tìm trong báo cáo").fill("192.0.2")
  expect(page.locator("details")).to_have_count(2)
  btn("Xóa lọc").click()
  expect(page.locator("details")).to_have_count(8)
  open_report("System Health")
  expect(page.get_by_text("PostgreSQL",exact=True)).to_be_visible()
  btn("Tổng quan").click()
  expect(page.get_by_text("Phòng mới tạo")).to_be_visible()
 print("PASS FE7 reports: 6 tabs, totals, dates, CSV, search, filters, 1280/375")
 assert not errors, errors
 role='USER'
 n=len(requests)
 page.goto(root+'/admin')
 expect(page.get_by_text("Phiên hiện tại không có quyền quan sát.")).to_be_visible()
 assert len(requests)==n
 browser.close()
 print("PASS FE7 admin dashboard, 23 fixtures, filters, pagination, observer, role gate")
