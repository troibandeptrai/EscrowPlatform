"""Use only the two disposable FE-6 sessions and a fake Notification API."""
from playwright.sync_api import expect


def check_chat(buyer, seller):
    def button(page, name):
        return page.get_by_role("button", name=name, exact=True)

    box = buyer.get_by_role("textbox")
    draft = "Nháp FE6D"
    expect(box).to_be_editable()
    box.fill(draft)
    buyer.context.set_offline(True)
    try:
        box.fill(draft + " 1")
        box.fill(draft)
        expect(button(buyer, "Gửi")).to_be_disabled()
        box.press("Enter")
        expect(box).to_have_value(draft)
        expect(buyer.get_by_text("Đang ngoại tuyến", exact=True)).to_be_visible()
    finally:
        buyer.context.set_offline(False)
    expect(button(buyer, "Gửi")).to_be_enabled()
    expect(box).to_have_value(draft)
    expect(seller.get_by_text(draft, exact=True)).to_have_count(0)
    box.fill("")
    seller.evaluate("""() => {
      window.originalNotification = window.Notification;
      window.popups = [];
      window.Notification = class {
        static permission = 'denied';
        constructor(title, options) { window.popups.push([title, options]); }
        close() {}
      };
    }""")
    button(seller, "Bật thông báo").click()
    expect(seller.get_by_text("Trình duyệt đã chặn", exact=False)).to_be_visible()
    seller.evaluate("Notification.permission = 'granted'")
    button(seller, "Bật thông báo").click()
    expect(button(seller, "Tắt thông báo")).to_be_visible()
    button(seller, "Điều khoản").click()
    seller.evaluate("Object.defineProperty(document,'hidden',{configurable:true,value:true})")
    text = "Tin riêng FE6D"
    try:
        box.fill(text)
        box.press("Enter")
        expect(seller.get_by_text("1 tin chưa đọc · Xem trao đổi", exact=True)).to_be_visible()
        expect(seller).to_have_title("(1) Tin mới · nguoitrunggian")
        seller.wait_for_function("window.popups.length > 0")
        assert seller.evaluate("window.popups") == [["nguoitrunggian · Có tin nhắn mới", {"tag": "nguoitrunggian-room"}]]
    finally:
        seller.evaluate("() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); }")
    seller.get_by_text("1 tin chưa đọc · Xem trao đổi", exact=True).click()
    seller.get_by_text(text, exact=True).scroll_into_view_if_needed()
    expect(buyer.locator("article").filter(has_text=text)).to_contain_text("Đã đọc")
    expect(seller).not_to_have_title("(1) Tin mới · nguoitrunggian")
    button(seller, "Tắt thông báo").click()
    seller.evaluate("() => { window.Notification = window.originalNotification; delete window.originalNotification; }")

    def lost(route):
        assert route.fetch().ok
        route.abort()

    buyer.route("**/messages", lost, times=1)
    repeat = "Gửi lại FE6D"
    box.fill(repeat)
    box.press("Enter")
    button(buyer, "Thử gửi lại").click()
    expect(box).to_have_value("")
    expect(seller.get_by_text(repeat, exact=True)).to_have_count(1)
    assert seller.evaluate("document.documentElement.scrollWidth <= innerWidth")
    print("PASS FE6D offline draft, notification permission and privacy, unread title, read receipt and retry", flush=True)
