"""Run through the primary Next routes using three new anonymous sessions."""
import re
from playwright.sync_api import expect


def entry(browser, root, api, errors, creator_role="SELLER"):
    def fresh(width):
        ctx = browser.new_context(viewport={"width": width, "height": 840})
        page = ctx.new_page()
        page.on("pageerror", lambda exc: errors.append(str(exc)[:120]))
        page.goto(root, timeout=110000)
        expect(page.get_by_text("Không gian giao dịch của bạn", exact=True)).to_be_visible()
        return page

    def preview(page, code):
        page.locator('a[href="/join"]').click()
        page.locator('[name="join-code"]').fill(code)
        with page.expect_response(api + "/api/v1/rooms/lookup") as response:
            page.get_by_role("button", name="Xem trước phòng").click()
        result = response.value.json()
        assert response.value.ok, response.value.status
        assert "phoneNumber" not in str(result) and "bankDestination" not in str(result)
        assert result["joiningRole"] == ("BUYER" if creator_role == "SELLER" else "SELLER")
        expect(page.get_by_text("Tài liệu FE6B", exact=True)).to_be_visible()
        page.locator('[name="display-name"]').fill("Bên nhận mẫu")
        page.get_by_label("Tài khoản mẫu").select_option("DEMO2")
        submit = page.get_by_role("button", name="Đồng ý điều kiện và tham gia")
        expect(submit).to_be_disabled()
        page.get_by_label("Tôi xác nhận đã đọc").check()
        expect(submit).to_be_enabled()
        return submit

    owner = fresh(1280)
    owner.get_by_role("link", name="Tạo giao dịch", exact=True).click()
    owner.get_by_role("button", name=re.compile("^Người bán" if creator_role == "SELLER" else "^Người mua")).click()
    owner.locator("#transaction-amount").fill("10000")
    owner.get_by_role("button", name="Tiếp tục").click()
    for field, value in [("displayName", "Bên tạo mẫu"), ("title", "Tài liệu FE6B"),
                         ("description", "Đọc mô tả mẫu trước khi tham gia")]:
        owner.locator('form [name="' + field + '"]').fill(value)
    owner.get_by_label("Tài khoản mẫu").select_option("DEMO")
    publish = owner.get_by_role("button", name="Tạo phòng và công bố điều kiện")
    expect(publish).to_be_disabled()
    consent = owner.get_by_label("Tôi đồng ý với vai trò")
    consent.check()
    owner.locator('form [name="additionalTerms"]').fill("Điều khoản bổ sung mẫu")
    expect(consent).not_to_be_checked()
    expect(publish).to_be_disabled()
    consent.check()
    with owner.expect_response(api + "/api/v1/rooms") as created:
        publish.click()
    assert created.value.ok, (created.value.status,created.value.json().get("message"))
    code = owner.locator("section[aria-label='Mời người còn lại'] code").inner_text()
    assert re.fullmatch("LP-[a-zA-Z0-9]{5}", code)
    assert code == created.value.json()["roomCode"]
    target = "/room/" + created.value.json()["roomId"]
    expect(owner.get_by_role("button", name="Trao đổi", exact=True)).to_be_disabled()
    expect(owner.get_by_role("button", name="Thanh toán", exact=True)).to_be_disabled()
    expect(owner.locator('[aria-label="Khung QR minh họa"]')).to_have_count(0)
    owner.context.grant_permissions(["clipboard-read", "clipboard-write"], origin=root)
    owner.get_by_role("button", name="Sao chép mã phòng").click()
    expect(owner.get_by_text("Đã sao chép mã phòng.", exact=True)).to_be_visible()
    assert owner.evaluate("navigator.clipboard.readText()") == code
    assert owner.context.request.post(api + "/api/v1/rooms/lookup", data={"roomCode":code}).status == 404
    print("PASS FE6B anonymous creator, consent, copy code and self-join denied", creator_role, flush=True)
    buyer = fresh(375)
    other = fresh(900)
    first = preview(buyer, code)
    late = preview(other, code)
    assert other.context.request.get(api + "/api/v1" + target.replace("/room/", "/rooms/")).status == 404
    with buyer.expect_response(api + "/api/v1/rooms/claim") as claimed:
        first.click()
    assert claimed.value.ok, (claimed.value.status,claimed.value.json().get("message"))
    with other.expect_response(api + "/api/v1/rooms/claim") as rejected:
        late.click()
    assert rejected.value.status == 404
    expect(other.locator("p.inline-error")).to_contain_text("Mã phòng không còn khả dụng")
    expect(other.locator('[name="join-code"]')).to_have_value("")
    expect(late).to_have_count(0)
    assert other.context.request.post(api + "/api/v1/rooms/lookup", data={"roomCode":code}).status == 404
    other.context.close()
    for page in (owner, buyer):
        expect(page).to_have_url(re.compile(re.escape(target) + r"(?:\?.*)?$"))
        expect(page.get_by_text("Mã mời đã dùng.", exact=False)).to_be_visible()
        expect(page.get_by_role("button", name="Sao chép mã phòng")).to_have_count(0)
        expect(page.get_by_text("2/2 bên đã đồng ý điều khoản", exact=True)).to_be_visible()
        expect(page.get_by_role("button", name="Trao đổi", exact=True)).to_be_disabled()
        expect(page.get_by_text("Mở tranh chấp", exact=True)).to_have_count(0)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.goto(root)
        page.locator('a[href="' + target + '"]').click()
        expect(page.get_by_role("button", name="Trao đổi", exact=True)).to_be_disabled()
    print("PASS FE6B preview, roles, one-time claim, stale preview, member refresh, locked chat and reopen", flush=True)
    payer, seller = (owner, buyer) if creator_role == "BUYER" else (buyer, owner)
    details = payer.locator('article[aria-label="Chi tiết thanh toán"]')
    expect(details.get_by_role("img", name="Khung QR minh họa")).to_be_visible()
    expect(details).to_contain_text("11.000 ₫")
    expect(details).to_contain_text("1.000 ₫")
    expect(seller.locator('[aria-label="Khung QR minh họa"]')).to_have_count(0)
    expect(seller.get_by_text("Người bán không cần thanh toán.")).to_be_visible()
    return owner, buyer
