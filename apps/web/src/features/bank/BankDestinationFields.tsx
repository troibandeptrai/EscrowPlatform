"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { BankDestinationInput } from "@/domain/models";
import { Field } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";

interface BankCatalogueItem {
  code: string;
  shortName: string;
  name: string;
}

interface BankCatalogueFieldsProps {
  idPrefix: string;
  values: BankDestinationInput;
  onChange: (patch: Partial<BankDestinationInput>) => void;
  disabled?: boolean;
}

type CatalogueStatus = "loading" | "ready" | "error";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseCatalogue(payload: unknown): BankCatalogueItem[] {
  if (!isRecord(payload) || !Array.isArray(payload.banks)) {
    throw new Error("Danh mục ngân hàng trả về không đúng định dạng.");
  }

  const seen = new Set<string>();
  const banks: BankCatalogueItem[] = [];

  for (const item of payload.banks) {
    if (!isRecord(item)) continue;

    const code = typeof item.code === "string" ? item.code.trim() : "";
    const shortName = typeof item.shortName === "string" ? item.shortName.trim() : "";
    const name = typeof item.name === "string" ? item.name.trim() : "";

    if (
      !/^[A-Za-z0-9._-]{2,32}$/.test(code)
      || !shortName
      || shortName.length > 80
      || !name
      || name.length > 160
      || seen.has(code)
    ) {
      continue;
    }

    seen.add(code);
    banks.push({ code, shortName, name });
  }

  if (banks.length === 0) {
    throw new Error("Danh mục ngân hàng hiện không có dữ liệu hợp lệ.");
  }

  return banks;
}

function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLocaleLowerCase("vi")
    .replace(/[^a-z0-9]/g, "");
}

function getBankInitials(value: string): string {
  const words = value.trim().split(/\s+/).filter(Boolean);
  if (words.length > 1) {
    return `${words[0][0] ?? "N"}${words[1][0] ?? "H"}`.toUpperCase();
  }
  return Array.from(value.trim()).slice(0, 2).join("").toUpperCase();
}

export function BankDestinationFields({
  idPrefix,
  values,
  onChange,
  disabled = false,
}: BankCatalogueFieldsProps) {
  const [banks, setBanks] = useState<BankCatalogueItem[]>([]);
  const [catalogueStatus, setCatalogueStatus] = useState<CatalogueStatus>("loading");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    const loadCatalogue = async () => {
      try {
        const response = await fetch("/api/banks", {
          method: "GET",
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error("Không thể tải danh mục ngân hàng.");
        }

        const payload: unknown = await response.json();
        const result = parseCatalogue(payload);

        if (active) {
          setBanks(result);
          setCatalogueStatus("ready");
        }
      } catch {
        if (active && !controller.signal.aborted) {
          setCatalogueStatus("error");
        }
      }
    };

    void loadCatalogue();

    return () => {
      active = false;
      controller.abort();
    };
  }, [loadAttempt]);

  const selectedBank = useMemo(
    () => banks.find((bank) => bank.code === values.bankCode) ?? null,
    [banks, values.bankCode],
  );

  const filteredBanks = useMemo(() => {
    const normalizedQuery = normalizeSearch(query);
    const result = normalizedQuery
      ? banks.filter((bank) => [bank.shortName, bank.name, bank.code]
        .some((candidate) => normalizeSearch(candidate).includes(normalizedQuery)))
      : banks;
    return result;
  }, [banks, query]);

  useEffect(() => {
    if (isOpen && activeIndex >= 0) {
      optionRefs.current[activeIndex]?.scrollIntoView({ block: "nearest" });
    }
  }, [activeIndex, isOpen]);

  const inputValue = isOpen ? query : (selectedBank?.shortName ?? "");

  const chooseBank = (bank: BankCatalogueItem) => {
    onChange({ bankCode: bank.code, bankName: bank.shortName });
    setQuery("");
    setActiveIndex(-1);
    setIsOpen(false);
  };

  const handleSearchChange = (value: string) => {
    setQuery(value);
    setActiveIndex(-1);
    setIsOpen(true);
    if (values.bankCode || values.bankName) {
      onChange({ bankCode: "", bankName: "" });
    }
  };

  return (
    <div className="bank-destination-fields">
      <div
        className="field bank-selector"
        onBlur={(event) => {
          const nextTarget = event.relatedTarget as Node | null;
          if (!nextTarget || !event.currentTarget.contains(nextTarget)) {
            setIsOpen(false);
            if (!selectedBank) setQuery("");
          }
        }}
      >
        <label className="field__label" htmlFor={`${idPrefix}-bank-search`}>
          Ngân hàng nhận tiền <span className="required-mark"> *</span>
        </label>
        <div className="bank-selector__control">
          <input
            id={`${idPrefix}-bank-search`}
            className="input bank-selector__input"
            type="text"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={isOpen}
            aria-controls={`${idPrefix}-bank-options`}
            aria-activedescendant={isOpen && filteredBanks[activeIndex] ? `${idPrefix}-bank-option-${activeIndex}` : undefined}
            aria-required="true"
            autoComplete="off"
            placeholder={catalogueStatus === "loading" ? "Đang tải danh mục ngân hàng..." : "Tìm theo tên ngân hàng..."}
            value={inputValue}
            disabled={disabled || catalogueStatus !== "ready"}
            onFocus={() => {
              setIsOpen(true);
              setQuery("");
              setActiveIndex(-1);
            }}
            onChange={(event) => handleSearchChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setIsOpen(false);
                setQuery("");
                setActiveIndex(-1);
              } else if (event.key === "ArrowDown") {
                event.preventDefault();
                setIsOpen(true);
                setActiveIndex((current) => Math.min(current + 1, Math.max(filteredBanks.length - 1, 0)));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setIsOpen(true);
                setActiveIndex((current) => Math.max(current - 1, 0));
              } else if (event.key === "Enter" && isOpen && filteredBanks[activeIndex]) {
                event.preventDefault();
                chooseBank(filteredBanks[activeIndex]);
              }
            }}
          />
          <button
            type="button"
            className="bank-selector__toggle"
            aria-label={isOpen ? "Đóng danh sách ngân hàng" : "Mở danh sách ngân hàng"}
            aria-expanded={isOpen}
            disabled={disabled || catalogueStatus !== "ready"}
            onClick={() => {
              setIsOpen((current) => !current);
              setQuery("");
              setActiveIndex(-1);
            }}
          >
            <Icon name="chevron-down" size={16} />
          </button>

          {isOpen && catalogueStatus === "ready" && (
            <div
              className="bank-selector__menu"
              id={`${idPrefix}-bank-options`}
              role="listbox"
              aria-label="Danh sách ngân hàng"
            >
              {filteredBanks.length > 0 ? filteredBanks.map((bank, index) => (
                <button
                  id={`${idPrefix}-bank-option-${index}`}
                  className={`bank-selector__option${bank.code === values.bankCode ? " is-selected" : ""}${index === activeIndex ? " is-active" : ""}`}
                  type="button"
                  role="option"
                  aria-selected={bank.code === values.bankCode}
                  key={bank.code}
                  ref={(node) => { optionRefs.current[index] = node; }}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => chooseBank(bank)}
                >
                  <span className="bank-selector__mark" aria-hidden="true">
                    {getBankInitials(bank.shortName)}
                  </span>
                  <span className="bank-selector__option-copy">
                    <strong>{bank.shortName}</strong>
                    <small>{bank.name}</small>
                  </span>
                  {bank.code === values.bankCode && <Icon name="check" size={15} />}
                </button>
              )) : (
                <p className="bank-selector__empty">Không tìm thấy ngân hàng phù hợp.</p>
              )}
            </div>
          )}
        </div>
        {catalogueStatus === "loading" && (
          <p className="field__hint">Đang tải danh sách ngân hàng được hỗ trợ.</p>
        )}
        {catalogueStatus === "error" && (
          <div className="bank-selector__load-error">
            <p className="field__hint field__hint--error">Không tải được danh mục ngân hàng. Bạn cần tải lại trước khi tiếp tục.</p>
            <button type="button" className="text-link" onClick={() => { setCatalogueStatus("loading"); setLoadAttempt((current) => current + 1); }}>
              Thử tải lại danh sách
            </button>
          </div>
        )}
        {selectedBank && catalogueStatus === "ready" && (
          <p className="field__hint">Đã chọn {selectedBank.shortName}.</p>
        )}
        {catalogueStatus === "ready" && (
          <p className="field__hint">Danh mục các ngân hàng VietQR hỗ trợ, được làm mới tối đa mỗi ngày.</p>
        )}
      </div>

      <div className="field-grid">
        <Field
          label="Số tài khoản"
          name={`${idPrefix}-account-number`}
          value={values.accountNumber}
          onChange={(event) => onChange({ accountNumber: event.target.value.replace(/\D/g, "").slice(0, 20) })}
          placeholder="Nhập số tài khoản"
          inputMode="numeric"
          autoComplete="off"
          required
          maxLength={20}
          disabled={disabled}
        />
        <Field
          label="Tên chủ tài khoản"
          name={`${idPrefix}-account-holder`}
          value={values.accountHolderName}
          onChange={(event) => onChange({ accountHolderName: event.target.value })}
          placeholder="Nhập đúng tên chủ tài khoản"
          required
          maxLength={120}
          autoComplete="off"
          disabled={disabled}
        />
      </div>
      <p className="fine-print">
        Chọn ngân hàng theo tên. Số tài khoản và tên chủ tài khoản được mã hóa trước khi lưu; việc chọn ngân hàng không xác minh quyền sở hữu tài khoản.
      </p>
    </div>
  );
}
