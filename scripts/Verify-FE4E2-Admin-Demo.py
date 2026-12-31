"""Browser verification of isolated static mock admin dashboard."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1] / "apps" / "web" / "test-fixtures" / "admin-demo"


class SilentHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def verify(chromium=None, screenshot=None):
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SilentHandler, directory=str(ROOT)))
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    base = f"http://127.0.0.1:{server.server_port}"
    try:
        with sync_playwright() as p:
            options = {"headless": True}
            if chromium:
                options["executable_path"] = chromium
            browser = p.chromium.launch(**options)
            try:
                for width, height in [(1280, 900), (390, 844)]:
                    context = browser.new_context(viewport={"width": width, "height": height})
                    blocked, errors = [], []

                    def restrict(route):
                        u = urlsplit(route.request.url)
                        if (f"{u.scheme}://{u.netloc}" == base and
                                u.path in ["/index.html", "/dashboard.css", "/dashboard.js", "/finance.js", "/finance-view.js", "/favicon.ico"]
                                and route.request.method in ["GET", "HEAD"]):
                            route.continue_()
                        else:
                            blocked.append(u.path)
                            route.abort()

                    context.route("**/*", restrict)
                    page = context.new_page()
                    page.on("pageerror", lambda error: errors.append(str(error)))
                    page.goto(base + "/index.html")
                    expect(page.get_by_role("heading", name="Nhận diện Admin")).to_be_visible()
                    expect(page.locator("#admin-shell")).not_to_be_visible()
                    expect(page.locator("#workspace")).to_be_empty()
                    scenario = page.get_by_label("Tình huống kiểm thử")
                    check = page.get_by_role("button", name="Kiểm tra tình huống mẫu")
                    for value, reason in [("user", "vai trò"), ("device", "thiết bị"), ("network", "mạng")]:
                        scenario.select_option(value)
                        check.click()
                        expect(page.locator("#access-result")).to_contain_text(reason)
                        expect(page.locator("#challenge")).not_to_be_visible()
                        expect(page.locator("#admin-shell")).not_to_be_visible()
                    scenario.select_option("recognized")
                    check.click()
                    expect(page.locator("#challenge")).to_be_visible()
                    # Changing sample context must discard the previous challenge.
                    scenario.select_option("network")
                    expect(page.locator("#challenge")).not_to_be_visible()
                    scenario.select_option("recognized")
                    check.click()
                    wrong = page.get_by_role("button", name="Mô phỏng mã sai")
                    valid = page.get_by_role("button", name="Mô phỏng mã hợp lệ")
                    for _ in range(3):
                        wrong.click()
                    expect(page.locator("#access-result")).to_contain_text("bị khóa")
                    expect(valid).to_be_disabled()
                    expect(wrong).to_be_disabled()
                    expect(page.locator("#admin-shell")).not_to_be_visible()
                    check.click()
                    valid.click()
                    expect(page.locator("#access-screen")).not_to_be_visible()
                    expect(page.get_by_role("heading", name="Tổng quan", exact=True)).to_be_visible()
                    expect(page.locator(".notice")).to_contain_text("Không có giao dịch thật")
                    expect(page.locator(".metric-value").first).to_contain_text("138.200.000")
                    expect(page.locator(".g-kpis article").nth(3)).to_contain_text("900.000")
                    assert page.locator(".bar").first.evaluate("(e)=>e.getBoundingClientRect().height") > 1
                    if screenshot and width == 1280:
                        page.screenshot(path=screenshot, full_page=True)
                    def nav(name):
                        page.get_by_role("navigation").get_by_role("button", name=name, exact=True).click()
                        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1"), name
                    nav("Giao dịch")
                    expect(page.locator("#room-results tbody tr")).to_have_count(6)
                    page.get_by_label("Tìm kiếm").fill("DEMO-003")
                    expect(page.locator("#room-results tbody tr")).to_have_count(1)
                    page.get_by_role("button", name="Xem DEMO-003").click()
                    expect(page.get_by_role("dialog")).to_be_visible()
                    expect(page.get_by_role("dialog")).to_contain_text("1.800.000")
                    page.get_by_role("button", name="Đóng").click()
                    expect(page.get_by_role("dialog")).not_to_be_visible()
                    page.get_by_role("button", name="Vào phòng tranh chấp").click()
                    expect(page.get_by_role("heading", name="Phòng ROOM-D01")).to_be_visible()
                    expect(page.locator(".participant")).to_have_count(3)
                    phones = page.locator(".phone-value")
                    masked = "••• ••• ••••"
                    expect(phones).to_have_text([masked, masked])
                    expect(page.locator(".participant").last.locator("[data-phone]")).to_have_count(0)
                    page.get_by_role("button", name="Hiện số người mua").click()
                    expect(phones).to_have_text(["+1 202 555 0101", masked])
                    page.get_by_role("button", name="Hiện số người bán").click()
                    expect(phones).to_have_text(["+1 202 555 0101", "+1 202 555 0102"])
                    page.get_by_role("button", name="Ẩn số người mua").click()
                    expect(phones).to_have_text([masked, "+1 202 555 0102"])
                    page.emulate_media(media="print")
                    expect(phones.last).not_to_be_visible()
                    page.emulate_media(media="screen")
                    page.evaluate("window.dispatchEvent(new Event('pagehide'))")
                    expect(phones).to_have_text([masked, masked])
                    expect(page.get_by_text("Người thứ ba · chỉ quan sát")).to_be_visible()
                    expect(page.locator(".timeline-entry")).to_have_count(4)
                    expect(page.get_by_role("textbox")).to_have_count(0)
                    page.get_by_label("Chọn ghi chú mẫu").select_option("1")
                    page.get_by_role("button", name="Thêm ghi chú mẫu").click()
                    expect(page.locator(".review-note")).to_have_text("Cần làm rõ nội dung bàn giao.")
                    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
                    if screenshot and width == 1280:
                        page.screenshot(path=screenshot, full_page=True)
                    page.get_by_role("button", name="Rời phòng mẫu").click()
                    page.get_by_role("button", name="Tham gia ROOM-D02").click()
                    expect(phones).to_have_text([masked, masked])
                    page.get_by_role("button", name="Hiện số người bán").click()
                    expect(phones).to_have_text([masked, "+1 202 555 0104"])
                    expect(page.get_by_text("Chưa có ghi chú.")).to_be_visible()
                    page.get_by_role("button", name="Rời phòng mẫu").click()
                    page.get_by_role("button", name="Tham gia ROOM-D01").click()
                    expect(phones).to_have_text([masked, masked])
                    expect(page.locator(".review-note")).to_have_count(1)
                    page.get_by_role("button", name="Đánh dấu đã xem xét").click()
                    expect(page.locator(".review-trail li")).to_have_count(3)
                    nav("Tranh chấp")
                    page.get_by_label("Tìm phòng").fill("<img src=x>")
                    expect(page.get_by_text("Không có phòng phù hợp.")).to_be_visible()
                    expect(page.locator("img")).to_have_count(0)
                    page.get_by_label("Tìm phòng").fill("demo-003")
                    page.get_by_label("Ưu tiên",exact=True).select_option("Cao")
                    page.get_by_label("Tiến độ xem").select_option("Đã xem xét")
                    expect(page.locator(".review-row")).to_have_count(1)
                    page.get_by_role("button", name="Xóa bộ lọc").click()
                    expect(page.locator(".review-row")).to_have_count(2)
                    nav("Báo cáo")
                    expect(page.locator(".metric-value")).to_have_text(["0","1","1"])
                    expect(page.locator("#workspace")).not_to_contain_text("Cần làm rõ nội dung bàn giao.")
                    page.evaluate("window.print=()=>window.didPrint=true")
                    page.locator("#print-report").click()
                    assert page.evaluate("window.didPrint")
                    page.emulate_media(media="print")
                    expect(page.locator(".sidebar")).not_to_be_visible()
                    expect(page.locator(".review-row").first).to_be_visible()
                    page.emulate_media(media="screen")
                    nav("Giao dịch")
                    page.get_by_label("Tìm kiếm").fill("<img src=x>")
                    expect(page.get_by_text("Không có hồ sơ phù hợp.")).to_be_visible()
                    assert page.locator("img").count() == 0
                    page.get_by_label("Tìm kiếm").fill("")
                    page.get_by_label("Loại", exact=True).select_option("Hoàn tiền")
                    expect(page.locator("#room-results tbody tr")).to_have_count(3)
                    page.get_by_label("Trạng thái").select_option("Chờ xử lý")
                    expect(page.locator("#room-results tbody tr")).to_have_count(1)
                    nav("Dòng tiền")
                    expect(page.locator(".metric-value").nth(1)).to_contain_text("124.500.000")
                    expect(page.locator("#g-audit")).to_contain_text("Yêu cầu in báo cáo")
                    expect(page.locator(".fee-panel")).to_contain_text("nguoitrunggian giữ lại phí trung gian đã thu")
                    expect(page.locator(".fee-line")).to_have_count(7)
                    expect(page.locator(".fee-track i").first).to_have_js_property("tagName", "I")
                    assert page.locator(".fee-track i").first.evaluate("el=>el.getBoundingClientRect().width>0")
                    expect(page.locator(".fee-summary")).to_contain_text("900.000")
                    expect(page.locator(".fee-summary")).to_contain_text("100.000")
                    expect(page.locator(".fee-summary")).to_contain_text("Chưa có dữ liệu")
                    page.locator("#fee-details summary").click()
                    expect(page.locator("#fee-details tbody tr")).to_have_count(7)
                    expect(page.locator("#fee-details tbody tr").last).to_contain_text("Chờ xác minh")
                    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
                    with page.expect_download() as download:
                        page.locator("#fee-export").click()
                    fees = Path(download.value.path()).read_text(encoding="utf-8-sig").splitlines()
                    assert len(fees)==8 and fees[-1].endswith(",,100000,,PENDING")
                    assert sum(int(line.split(",")[5] or 0) for line in fees[1:])==900000
                    expect(page.locator("#g-audit")).to_contain_text("Yêu cầu xuất CSV phí")
                    page.get_by_label("Khoảng thời gian").select_option("day")
                    expect(page.locator(".fee-line")).to_have_count(1)
                    expect(page.locator(".g-kpis article").nth(3)).to_contain_text("Chưa xác minh")
                    nav("Báo cáo")
                    expect(page.locator("#workspace")).to_contain_text("Chưa xác minh")
                    expect(page.locator("#workspace")).to_contain_text("nguoitrunggian giữ lại phí trung gian đã thu")
                    page.locator("#g-open").click()
                    expect(page.locator(".metric-value").nth(1)).to_contain_text("18.500.000")
                    expect(page.locator(".g-row")).to_have_count(7)
                    expect(page.locator(".g-kpis")).to_contain_text("132.000.000")
                    page.locator("#period").select_option("month")
                    expect(page.locator(".g-row")).to_have_count(19)
                    page.locator("#g-search").fill("ref-014")
                    page.locator("#g-status").select_option("partial")
                    page.locator("#g-stage").select_option("processed")
                    page.locator("#g-type").select_option("OUT")
                    expect(page.locator(".g-row")).to_have_count(1)
                    page.locator(".g-row summary").click()
                    expect(page.locator(".g-proof")).to_contain_text("2.300.000")
                    expect(page.locator("#g-audit")).to_contain_text("Xem EV-014")
                    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
                    with page.expect_download() as download:
                        page.locator("#g-export").click()
                    content = Path(download.value.path()).read_text(encoding="utf-8-sig").splitlines()
                    assert len(content) == 2 and content[1].startswith("EV-014,")
                    assert "REF-014" not in content[1]
                    expect(page.locator("#g-audit")).to_contain_text("Yêu cầu xuất CSV")
                    page.locator("#g-search").fill("<img src=x>")
                    expect(page.locator("#g-export")).to_be_disabled()
                    expect(page.locator("#g-audit")).not_to_contain_text("<img src=x>")
                    expect(page.locator("#g-audit")).not_to_contain_text("ref-014")
                    assert not page.locator("#g-results img").count()
                    page.locator("#g-reset").click()
                    expect(page.locator(".g-row")).to_have_count(19)
                    page.locator("#g-from").fill("2026-11-01")
                    page.locator("#g-to").fill("2026-11-30")
                    page.locator("#g-apply").click()
                    expect(page.locator("#workspace")).to_contain_text("Không có dữ liệu")
                    page.locator("#g-from").fill("2026-12-19")
                    page.locator("#g-apply").click()
                    expect(page.locator("#g-error")).to_contain_text("không hợp lệ")
                    page.locator("#period").select_option("week")
                    print(f"PASS FE-4G {width}px: period, filters, evidence, export, audit and empty states")
                    nav("Lưu lượng")
                    expect(page.get_by_text("192.0.2.xxx")).to_be_visible()
                    nav("Security / SOC")
                    expect(page.locator("tbody tr")).to_have_count(3)
                    nav("Nhật ký")
                    page.get_by_label("Loại nhật ký").select_option("Security")
                    expect(page.locator("#log-results tbody tr")).to_have_count(2)
                    page.get_by_label("Mức độ").select_option("Cao")
                    expect(page.locator("#log-results tbody tr")).to_have_count(1)
                    nav("System Health")
                    expect(page.get_by_text("Không gửi request kiểm tra sức khỏe")).to_be_visible()
                    page.get_by_role("button", name="Thoát phiên mẫu").click()
                    expect(page.get_by_role("heading", name="Nhận diện Admin")).to_be_visible()
                    expect(page.locator("#workspace")).to_be_empty()
                    check.click()
                    valid.click()
                    nav("Dòng tiền")
                    expect(page.locator("#g-audit li")).to_have_count(1)
                    nav("Báo cáo")
                    expect(page.locator(".metric-value")).to_have_text(["2","0","0"])
                    nav("Tranh chấp")
                    page.get_by_role("button", name="Tham gia ROOM-D01").click()
                    expect(phones).to_have_text([masked, masked])
                    expect(page.get_by_text("Chưa có ghi chú.")).to_be_visible()
                    page.reload()
                    expect(page.get_by_role("heading", name="Nhận diện Admin")).to_be_visible()
                    expect(page.locator("#admin-shell")).not_to_be_visible()
                    assert page.evaluate("Object.keys(localStorage).length === 0 && Object.keys(sessionStorage).length === 0")
                    assert not errors, errors
                    assert not blocked, blocked
                    context.close()
                    print(f"PASS: {width}px mock access scenarios, reset, dashboard, independent phone toggles and masking, dispute room and isolated notes, filters, masked sample IPs, no off-page requests")
            finally:
                browser.close()
    finally:
        server.shutdown()
        server.server_close()
        thread.join()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--chromium")
    parser.add_argument("--screenshot")
    args = parser.parse_args()
    verify(args.chromium,args.screenshot)
