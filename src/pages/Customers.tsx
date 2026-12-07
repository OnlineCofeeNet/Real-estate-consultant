import React, { useState, useMemo } from "react";
import { useLiveQuery } from "../db/db";
import { db } from "../db/db";
import {
  Plus,
  Search,
  Edit,
  Trash2,
  Download,
  Upload,
  Send,
  MessageCircle,
  Phone,
  CreditCard,
  Calendar,
  CheckCircle2,
  AlertCircle,
  Building2,
  UserCheck,
  Filter,
  Smartphone,
  Bot,
  RefreshCw,
  RotateCcw,
  Star,
  Tag,
  MessageSquare,
  BookOpen
} from "lucide-react";
import type { Customer, Settings, Contract, NoteItem } from "../types";
import { moveToTrash } from "../utils/trashService";
import { RecycleBinModal } from "../components/RecycleBinModal";
import { NotesModal } from "../components/NotesModal";
import toast from "react-hot-toast";
import * as XLSX from "xlsx";
import DatePicker from "react-multi-date-picker";
import persian from "react-date-object/calendars/persian";
import persian_fa from "react-date-object/locales/persian_fa";
import moment from "moment-jalaali";
import axios from "axios";
import {
  normalizeSearchQuery,
  toPersianDigits,
  toEnglishDigits,
  appendAgencySignature,
  getAgencySignature,
  formatTemplateMessage,
} from "../utils/format";
import { useDebounce } from "../hooks/useDebounce";
import { useSubmitLock } from "../hooks/useSubmitLock";
import { compactPayload, normalizeCustomerPayload, normalizeOptionalString } from "../utils/payloadNormalizer";

const initialCustomerForm: Partial<Customer> = {
  fullName: "",
  nationalId: "",
  phone: "",
  phone2: "",
  birthDate: "",
  contractStartDate: "",
  contractEndDate: "",
  rentDueDay: undefined,
  rentPaymentDate: "",
  autoSendMessages: false,
  roles: [],
  customerType: "other",
  hasUncollectedCheque: false,
  hasDebt: false,
  debtAmount: 0,
  telegramId: "",
  rubikaId: "",
  baleId: "",
};

const Customers = () => {
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 300);
  const { isLocked, runWithLock } = useSubmitLock();
  const [isAdvancedSearchOpen, setIsAdvancedSearchOpen] = useState(false);
  const [minAmount, setMinAmount] = useState("");
  const [maxAmount, setMaxAmount] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [agentFilter, setAgentFilter] = useState("");
  const [dealTypeFilter, setDealTypeFilter] = useState<"all" | "sale" | "rent">("all");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "uncollected_cheque" | "debt" | "landlord" | "buyer_landlord"
  >("all");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isMessageModalOpen, setIsMessageModalOpen] = useState(false);
  const [selectedCustomers, setSelectedCustomers] = useState<number[]>([]);
  const [messageText, setMessageText] = useState("");

  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [customerToDelete, setCustomerToDelete] = useState<number | null>(null);
  const [showRecycleBin, setShowRecycleBin] = useState(false);

  // Starring, Tagging & Notes states
  const [onlyStarredFilter, setOnlyStarredFilter] = useState(false);
  const [tagFilter, setTagFilter] = useState('all');
  const [isNotesModalOpen, setIsNotesModalOpen] = useState(false);
  const [notesTargetCustomer, setNotesTargetCustomer] = useState<Customer | null>(null);
  const [tagInputMap, setTagInputMap] = useState<{ [id: number]: string }>({});

  const settings = useLiveQuery(() => db.settings.get(1));
  const contracts = useLiveQuery(() => db.contracts.toArray());
  const allCustomers = useLiveQuery(() => db.customers.toArray());

  // Toggle Starred
  const handleToggleStar = async (customer: Customer, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!customer.id) return;
    const newVal = !customer.isStarred;
    await db.customers.update(customer.id, { isStarred: newVal, updatedAt: Date.now() });
    toast.success(newVal ? 'مشتری ستاره‌دار شد' : 'ستاره مشتری برداشته شد');
  };

  // Add Tag
  const handleAddTag = async (customerId: number, tag: string) => {
    if (!tag.trim()) return;
    const cust = allCustomers?.find(c => c.id === customerId);
    if (!cust) return;
    const existing = cust.tags || [];
    if (existing.includes(tag.trim())) {
      toast.error('این برچسب قبلاً افزوده شده است');
      return;
    }
    const updated = [...existing, tag.trim()];
    await db.customers.update(customerId, { tags: updated, updatedAt: Date.now() });
    setTagInputMap(prev => ({ ...prev, [customerId]: '' }));
    toast.success(`برچسب «${tag}» اضافه شد`);
  };

  // Remove Tag
  const handleRemoveTag = async (customerId: number, tagToRemove: string) => {
    const cust = allCustomers?.find(c => c.id === customerId);
    if (!cust) return;
    const updated = (cust.tags || []).filter(t => t !== tagToRemove);
    await db.customers.update(customerId, { tags: updated, updatedAt: Date.now() });
  };

  // Unique available tags across all customers
  const allCustomerTags = useMemo(() => {
    const set = new Set<string>();
    (allCustomers || []).forEach(c => {
      (c.tags || []).forEach(t => { if (t?.trim()) set.add(t.trim()); });
    });
    return Array.from(set).sort();
  }, [allCustomers]);

  // Unique available agents for filtering
  const availableAgents = useMemo(() => {
    const set = new Set<string>();
    (settings?.agents || []).forEach(a => { if (a.fullName?.trim()) set.add(a.fullName.trim()); });
    (contracts || []).forEach(c => { if (c.agentName?.trim()) set.add(c.agentName.trim()); });
    return Array.from(set).sort();
  }, [settings?.agents, contracts]);

  // محاسبه هوشمند وضعیت چک، بدهی، موجر و خریدار برای هر مشتری
  const getCustomerStatus = (customer: Customer) => {
    const customerContracts = (contracts || []).filter(
      (c) =>
        (c.party1?.nationalId && c.party1.nationalId === customer.nationalId) ||
        (c.party1?.phone && c.party1.phone === customer.phone) ||
        (c.party2?.nationalId && c.party2.nationalId === customer.nationalId) ||
        (c.party2?.phone && c.party2.phone === customer.phone),
    );

    // ۱. چک وصول نشده (قرمز)
    const hasUncollectedCheque = Boolean(
      customer.hasUncollectedCheque ||
      customerContracts.some(
        (c) =>
          ((c.party1?.phone === customer.phone ||
            c.party1?.nationalId === customer.nationalId) &&
            c.party1PaymentMethod === "cheque" &&
            c.status !== "completed") ||
          ((c.party2?.phone === customer.phone ||
            c.party2?.nationalId === customer.nationalId) &&
            c.party2PaymentMethod === "cheque" &&
            c.status !== "completed"),
      ),
    );

    // ۲. بدهی دارند (نارنجی)
    const hasDebt = Boolean(
      customer.hasDebt ||
      (customer.debtAmount && customer.debtAmount > 0) ||
      customerContracts.some(
        (c) =>
          ((c.party1?.phone === customer.phone ||
            c.party1?.nationalId === customer.nationalId) &&
            c.party1PaymentMethod === "credit") ||
          ((c.party2?.phone === customer.phone ||
            c.party2?.nationalId === customer.nationalId) &&
            c.party2PaymentMethod === "credit"),
      ),
    );

    // ۳. اشخاصی که موجر هستند (هایلایت توسی)
    const isLandlord = Boolean(
      customer.roles?.includes("موجر") ||
      customer.customerType === "landlord" ||
      customerContracts.some(
        (c) =>
          ((c.party1?.phone === customer.phone ||
            c.party1?.nationalId === customer.nationalId) &&
            c.party1Role === "موجر") ||
          ((c.party2?.phone === customer.phone ||
            c.party2?.nationalId === customer.nationalId) &&
            c.party2Role === "موجر"),
      ),
    );

    // ۴. خریداران (هایلایت سبز کمرنگ)
    const isBuyer = Boolean(
      customer.roles?.includes("خریدار") ||
      customer.customerType === "buyer" ||
      customerContracts.some(
        (c) =>
          ((c.party1?.phone === customer.phone ||
            c.party1?.nationalId === customer.nationalId) &&
            c.party1Role === "خریدار") ||
          ((c.party2?.phone === customer.phone ||
            c.party2?.nationalId === customer.nationalId) &&
            c.party2Role === "خریدار"),
      ),
    );

    // 5. Total transactions & Last contract date & Agents & Deal types
    let totalTransactionAmount = 0;
    let lastContractDate = '';
    const agents = new Set<string>();
    const dealTypes = new Set<string>();
    const allDates: string[] = [];

    // Also check customer profile roles / type
    if (customer.roles?.includes('موجر') || customer.roles?.includes('مستاجر') || customer.customerType === 'landlord' || customer.customerType === 'tenant') {
      dealTypes.add('rent');
    }
    if (customer.roles?.includes('خریدار') || customer.roles?.includes('فروشنده') || customer.customerType === 'buyer' || customer.customerType === 'seller') {
      dealTypes.add('sale');
    }

    customerContracts.forEach(c => {
      totalTransactionAmount += (c.totalPayable || 0);
      if (c.date) {
        allDates.push(c.date);
        if (!lastContractDate || c.date > lastContractDate) {
          lastContractDate = c.date;
        }
      }
      if (c.agentName?.trim()) agents.add(c.agentName.trim());
      if (c.type) dealTypes.add(c.type);
    });

    if (customer.createdAt) {
      try {
        const regDate = moment(customer.createdAt).format('jYYYY/jMM/jDD');
        allDates.push(regDate);
      } catch (e) {}
    }

    return {
      hasUncollectedCheque,
      hasDebt,
      debtAmount: customer.debtAmount,
      isLandlord,
      isBuyer,
      totalTransactionAmount,
      lastContractDate,
      agents: Array.from(agents),
      dealTypes: Array.from(dealTypes),
      allDates
    };
  };

  const filteredCustomers = useMemo(() => {
    if (!allCustomers) return [];
    let list = allCustomers;

    if (debouncedSearch.trim()) {
      const q = normalizeSearchQuery(debouncedSearch);
      list = list.filter((c) => {
        const nameMatch = normalizeSearchQuery(c.fullName).includes(q);
        const nationalIdMatch = normalizeSearchQuery(c.nationalId).includes(q);
        const phoneMatch = normalizeSearchQuery(c.phone).includes(q);
        const phone2Match = normalizeSearchQuery(c.phone2).includes(q);
        return nameMatch || nationalIdMatch || phoneMatch || phone2Match;
      });
    }

    if (minAmount) {
      list = list.filter(c => getCustomerStatus(c).totalTransactionAmount >= Number(minAmount));
    }
    if (maxAmount) {
      list = list.filter(c => getCustomerStatus(c).totalTransactionAmount <= Number(maxAmount));
    }

    if (agentFilter) {
      list = list.filter(c => getCustomerStatus(c).agents.includes(agentFilter));
    }

    if (dealTypeFilter !== 'all') {
      list = list.filter(c => getCustomerStatus(c).dealTypes.includes(dealTypeFilter));
    }

    if (fromDate) {
      list = list.filter(c => {
        const st = getCustomerStatus(c);
        return st.allDates.some(d => d >= fromDate) || (st.lastContractDate && st.lastContractDate >= fromDate);
      });
    }
    if (toDate) {
      list = list.filter(c => {
        const st = getCustomerStatus(c);
        return st.allDates.some(d => d <= toDate) || (st.lastContractDate && st.lastContractDate <= toDate);
      });
    }

    if (statusFilter === "uncollected_cheque") {
      list = list.filter((c) => getCustomerStatus(c).hasUncollectedCheque);
    } else if (statusFilter === "debt") {
      list = list.filter((c) => getCustomerStatus(c).hasDebt);
    } else if (statusFilter === "landlord") {
      list = list.filter((c) => getCustomerStatus(c).isLandlord);
    } else if (statusFilter === "buyer_landlord") {
      list = list.filter((c) => {
        const st = getCustomerStatus(c);
        return st.isBuyer || st.isLandlord;
      });
    }

    if (onlyStarredFilter) {
      list = list.filter((c) => Boolean(c.isStarred));
    }

    if (tagFilter !== "all") {
      list = list.filter((c) => c.tags && c.tags.includes(tagFilter));
    }

    return list;
  }, [allCustomers, debouncedSearch, statusFilter, contracts, minAmount, maxAmount, fromDate, toDate, agentFilter, dealTypeFilter, onlyStarredFilter, tagFilter]);

  const counts = useMemo(() => {
    if (!allCustomers)
      return {
        all: 0,
        uncollected_cheque: 0,
        debt: 0,
        landlord: 0,
        buyer_landlord: 0,
      };
    let uncollected_cheque = 0;
    let debt = 0;
    let landlord = 0;
    let buyer_landlord = 0;

    allCustomers.forEach((c) => {
      const st = getCustomerStatus(c);
      if (st.hasUncollectedCheque) uncollected_cheque++;
      if (st.hasDebt) debt++;
      if (st.isLandlord) landlord++;
      if (st.isBuyer || st.isLandlord) buyer_landlord++;
    });

    return {
      all: allCustomers.length,
      uncollected_cheque,
      debt,
      landlord,
      buyer_landlord,
    };
  }, [allCustomers, contracts]);

  const [currentPage, setCurrentPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState<number | "all">(10);

  React.useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, statusFilter]);

  const paginatedCustomers = React.useMemo(() => {
    if (pageSize === "all") return filteredCustomers;
    const start = (currentPage - 1) * pageSize;
    return filteredCustomers.slice(start, start + pageSize);
  }, [filteredCustomers, currentPage, pageSize]);

  const totalPages = pageSize === "all" ? 1 : Math.ceil(filteredCustomers.length / pageSize);
  const customers = paginatedCustomers;

  const [formData, setFormData] =
    useState<Partial<Customer>>(initialCustomerForm);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await runWithLock("save-customer", async () => {
      const cleanedPhone = toEnglishDigits(formData.phone || "").trim();
      const cleanedNationalId = toEnglishDigits(formData.nationalId || "").trim();

      if (!formData.fullName?.trim() || !cleanedPhone) {
        toast.error("لطفا نام و شماره موبایل را وارد کنید (فیلدهای اجباری)");
        return;
      }

      if (!/^09\d{9}$/.test(cleanedPhone)) {
        toast.error("شماره موبایل باید ۱۱ رقمی باشد و با 09 شروع شود");
        return;
      }

      if (cleanedNationalId.length > 0 && !/^\d{10}$/.test(cleanedNationalId)) {
        toast.error("کد ملی باید دقیقا ۱۰ رقم باشد");
        return;
      }

      const existingCustomers = await db.customers.toArray();
      const isDuplicate = existingCustomers.some(
        (c) =>
          c.id !== formData.id &&
          (c.phone === cleanedPhone ||
            (c.nationalId &&
              cleanedNationalId &&
              c.nationalId === cleanedNationalId)),
      );

      if (isDuplicate) {
        toast.error("مشتری با این شماره موبایل یا کد ملی قبلا ثبت شده است!");
        return;
      }

      const normalized = normalizeCustomerPayload({
        ...formData,
        phone: cleanedPhone,
        nationalId: cleanedNationalId,
      });

      const payload: Customer = compactPayload({
        ...formData,
        ...normalized,
        phone: cleanedPhone,
        nationalId: cleanedNationalId,
        createdAt: formData.createdAt || Date.now(),
        updatedAt: Date.now(),
      }) as Customer;
      if (!payload.nationalId) payload.nationalId = "";

      try {
        if (formData.id) {
          await db.customers.update(formData.id, payload as any);
          toast.success("اطلاعات مشتری بروزرسانی شد");
        } else {
          await db.customers.add({
            ...payload,
            roles: payload.roles || [],
            createdAt: Date.now(),
          });
          toast.success("مشتری با موفقیت ذخیره شد");
        }
        setIsModalOpen(false);
        setFormData(initialCustomerForm);
      } catch (err) {
        toast.error("خطا در ذخیره مشتری");
      }
    });
  };

  const handleDeleteClick = (id: number) => {
    setCustomerToDelete(id);
    setIsDeleteModalOpen(true);
  };

  const confirmDelete = async () => {
    if (customerToDelete === null) return;
    await runWithLock("delete-customer", async () => {
      try {
        const allContracts = await db.contracts.toArray();
        const invoices = await db.invoices.toArray();
        const isUsedInContract = allContracts.some(c => c.party1?.id === customerToDelete || c.party2?.id === customerToDelete);
        const isUsedInInvoice = invoices.some(i => i.customerId === customerToDelete);

        if (isUsedInContract || isUsedInInvoice) {
          toast.error("این مشتری دارای سابقه مالی یا قرارداد است و قابل حذف فیزیکی نیست. لطفاً وضعیت او را به 'غیرفعال' تغییر دهید.");
        } else {
          const cust = await db.customers.get(customerToDelete);
          if (cust) {
            await moveToTrash('customer', customerToDelete, cust.fullName, cust);
          }
        }
      } catch (e) {
        toast.error("خطا در بررسی سوابق مشتری");
      }
      setIsDeleteModalOpen(false);
      setCustomerToDelete(null);
    });
  };

  const exportToExcel = () => {
    if (!filteredCustomers || filteredCustomers.length === 0) return;
    const worksheet = XLSX.utils.json_to_sheet(
      filteredCustomers.map((c) => ({
        "نام و نام خانوادگی": c.fullName,
        "کد ملی": c.nationalId,
        موبایل: c.phone,
        "موبایل ۲": c.phone2 || "",
        "تاریخ تولد": c.birthDate || "",
        "تاریخ ثبت": new Date(c.createdAt).toLocaleDateString("fa-IR"),
      })),
    );
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "مشتریان");
    XLSX.writeFile(workbook, "customers.xlsx");
  };

  const importFromExcel = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: "binary" });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const data = XLSX.utils.sheet_to_json(ws);

        let imported = 0;
        for (const row of data as any[]) {
          const fullName =
            row["نام و نام خانوادگی"] || row["نام"] || row["fullName"] || "";
          const phone = toEnglishDigits(
            row["موبایل"] || row["تلفن"] || row["phone"] || "",
          );
          const nationalId = toEnglishDigits(
            row["کد ملی"] || row["کدملی"] || row["nationalId"] || "",
          );

          if (fullName && phone) {
            await db.customers.put({
              fullName,
              phone: phone.toString(),
              nationalId: nationalId.toString(),
              createdAt: Date.now(),
              roles: [],
            });
            imported++;
          }
        }
        toast.success(`${toPersianDigits(imported)} مشتری با موفقیت وارد شد`);
      } catch (err) {
        toast.error("خطا در خواندن فایل اکسل");
      }
    };
    reader.readAsBinaryString(file);
  };

  const syncFromBot = async () => {
    await runWithLock("sync-bot", async () => {
      const toastId = toast.loading("در حال دریافت مخاطبین از ربات...");
      try {
        const res = await axios.get("/api/bot/connected-users");
        if (res.data?.success && res.data.users) {
          let imported = 0;
          const currentCustomers = await db.customers.toArray();
          for (const user of res.data.users) {
            if (user.phone) {
              const cleanPhone = toEnglishDigits(user.phone).trim();
              const exists = currentCustomers.some(
                (c) => toEnglishDigits(c.phone || "").trim() === cleanPhone,
              );
              if (!exists) {
                const payload = compactPayload({
                  fullName: user.fullName || user.username || "مشتری از ربات",
                  phone: cleanPhone,
                  telegramId: user.platform === "telegram" ? normalizeOptionalString(user.chatId) : undefined,
                  baleId: user.platform === "bale" ? normalizeOptionalString(user.chatId) : undefined,
                  rubikaId: user.platform === "rubika" ? normalizeOptionalString(user.chatId) : undefined,
                  createdAt: Date.now(),
                  roles: [],
                  customerType: "other",
                });
                await db.customers.put({ ...payload, nationalId: "" } as Customer);
                imported++;
              }
            }
          }
          toast.success(`همگام‌سازی تکمیل شد. ${toPersianDigits(imported)} مشتری جدید اضافه گردید.`, {
            id: toastId,
          });
        } else {
          toast.error("خطا در دریافت اطلاعات از ربات", { id: toastId });
        }
      } catch (err) {
        toast.error("خطا در ارتباط با سرور", { id: toastId });
      }
    });
  };

  const handleSendSms = async () => {
    if (!messageText.trim()) {
      toast.error("متن پیام را وارد کنید");
      return;
    }
    if (selectedCustomers.length === 0) {
      toast.error("هیچ مشتری انتخاب نشده است");
      return;
    }
    await runWithLock("send-sms", async () => {
      toast.loading("در حال ارسال پیامک...", { id: "sendSms" });
      let successCount = 0;

      for (const cid of selectedCustomers) {
        const customer = allCustomers?.find((c) => c.id === cid);
        if (!customer || !customer.phone) continue;

        try {
          const res = await axios.post("/api/bot/send-sms", {
            phone: customer.phone,
            message: `سلام ${customer.fullName}\n${messageText.trim()}`,
          });
          if (res.data.success) {
            successCount++;
          }
        } catch (err) {
          console.error("SMS error:", err);
        }
      }

      toast.dismiss("sendSms");
      if (successCount > 0) {
        toast.success(
          `ارسال پیامک پایان یافت. موفق: ${toPersianDigits(successCount)} شماره`,
        );
      } else {
        toast.error("هیچ پیامکی ارسال نشد. تنظیمات پیامک را بررسی کنید.");
      }
      setIsMessageModalOpen(false);
      setMessageText("");
    });
  };

  const handleSendMessage = async () => {
    if (!messageText.trim()) {
      toast.error("متن پیام را وارد کنید");
      return;
    }
    if (selectedCustomers.length === 0) {
      toast.error("هیچ مشتری انتخاب نشده است");
      return;
    }

    await runWithLock("send-msg", async () => {
      toast.loading("در حال ارسال پیام...", { id: "sendMessage" });
      let successCount = 0;

      const isBusinessCard =
        messageText === settings?.defaultMessages?.businessCard;
      const imageBase64 =
        isBusinessCard && settings?.logoBase64 ? settings.logoBase64 : undefined;

      for (const cid of selectedCustomers) {
        const customer = allCustomers?.find((c) => c.id === cid);
        if (!customer) continue;

        const formattedText = messageText
          .replace(/{نام_مشتری}/g, customer.fullName)
          .replace(/{نام_املاک}/g, settings?.agencyName || "مشاور املاک")
          .replace(/{تلفن_املاک}/g, settings?.phone1 || "")
          .replace(/{آدرس_املاک}/g, settings?.address || "");

        const rawText = formattedText.includes(customer.fullName)
          ? formattedText
          : `جناب/سرکار ${customer.fullName}،\n\n${formattedText}`;
        const finalMessageText = appendAgencySignature(rawText, settings);

        const activePlatforms: { name: string; id: string }[] = [];
        const tgId = normalizeOptionalString(customer.telegramId || customer.messengerId);
        const baleId = normalizeOptionalString(customer.baleId);
        const rubikaId = normalizeOptionalString(customer.rubikaId);
        if (tgId) activePlatforms.push({ name: "telegram", id: tgId });
        if (baleId) activePlatforms.push({ name: "bale", id: baleId });
        if (rubikaId) activePlatforms.push({ name: "rubika", id: rubikaId });

        if (activePlatforms.length === 0) {
          await db.messageLogs.add({
            date: Date.now(),
            customerName: customer.fullName,
            phone: customer.phone,
            messenger: "هیچ‌کدام",
            message: finalMessageText,
            status: "failed",
          });
          continue;
        }

        for (const p of activePlatforms) {
          const cleanChatId = toEnglishDigits(p.id).trim();
          try {
            const res = await axios.post("/api/send-message", compactPayload({
              platform: p.name,
              chatId: cleanChatId,
              message: finalMessageText,
              imageBase64,
            }));

            if (res.data?.success) {
              successCount++;

              const resolvedId = res.data?.resolvedChatId || cleanChatId;
              let needsUpdate = false;
              const updatedCustomer = { ...customer };

              if (p.name === "telegram" && updatedCustomer.telegramId !== resolvedId) {
                updatedCustomer.telegramId = resolvedId;
                needsUpdate = true;
              } else if (p.name === "bale" && updatedCustomer.baleId !== resolvedId) {
                updatedCustomer.baleId = resolvedId;
                needsUpdate = true;
              } else if (p.name === "rubika" && updatedCustomer.rubikaId !== resolvedId) {
                updatedCustomer.rubikaId = resolvedId;
                needsUpdate = true;
              }

              if (needsUpdate) {
                await db.customers.put(updatedCustomer);
              }

              await db.messageLogs.add({
                date: Date.now(),
                customerName: customer.fullName,
                phone: customer.phone,
                messenger: p.name,
                message: finalMessageText,
                status: "sent",
                chatId: cleanChatId,
              } as any);
            } else {
              await db.messageLogs.add({
                date: Date.now(),
                customerName: customer.fullName,
                phone: customer.phone,
                messenger: p.name,
                message: finalMessageText,
                status: "failed",
                chatId: cleanChatId,
              } as any);
            }
          } catch (err: any) {
            console.log(
              "Customer message send notice:",
              err?.response?.data?.details ||
                err?.response?.data?.error ||
                err.message,
            );
            await db.messageLogs.add({
              date: Date.now(),
              customerName: customer.fullName,
              phone: customer.phone,
              messenger: p.name,
              message: finalMessageText,
              status: "failed",
              chatId: cleanChatId,
            } as any);
          }
        }
      }

      toast.dismiss("sendMessage");
      if (successCount > 0) {
        toast.success(
          `ارسال پیام پایان یافت. موفق: ${toPersianDigits(successCount)} پلتفرم`,
        );
      } else {
        toast.error(
          "هیچ پیامی ارسال نشد. مخاطبان باید ابتدا در ربات استارت (/start) زده باشند یا شناسه عددی چت آن‌ها ثبت شده باشد.",
        );
      }
      setIsMessageModalOpen(false);
      setMessageText("");
    });
  };

  return (
    <div className="space-y-6 animate-in fade-in">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-800">مدیریت مشتریان</h2>
          <p className="text-xs text-slate-500 mt-1">
            امکان جستجوی هوشمند بر اساس نام، کد ملی یا شماره همراه
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          
          {selectedCustomers.length > 0 && (
            <button
              disabled={isLocked("bulk-delete")}
              onClick={async () => {
                if (!window.confirm(`آیا از انتقال ${selectedCustomers.length} مشتری انتخاب شده به سطل بازیافت اطمینان دارید؟`)) return;
                await runWithLock("bulk-delete", async () => {
                  for (const id of selectedCustomers) {
                    const cust = await db.customers.get(id);
                    if (cust) {
                      await moveToTrash('customer', id, cust.fullName, cust);
                    }
                  }
                  setSelectedCustomers([]);
                });
              }}
              className="bg-red-100 hover:bg-red-200 disabled:opacity-50 disabled:cursor-not-allowed text-red-700 px-3.5 py-2.5 rounded-xl flex items-center gap-2 transition-colors shadow-sm font-bold animate-in fade-in zoom-in text-sm"
            >
              <Trash2 size={18} /> {isLocked("bulk-delete") ? "در حال حذف..." : `حذف (${toPersianDigits(selectedCustomers.length)})`}
            </button>
          )}
          {selectedCustomers.length > 0 && (

            <button
              onClick={() => setIsMessageModalOpen(true)}
              className="bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-2.5 rounded-xl flex items-center gap-2 transition-colors shadow-sm font-bold animate-in fade-in zoom-in text-sm"
            >
              <Send size={18} /> ارسال پیام (
              {toPersianDigits(selectedCustomers.length)})
            </button>
          )}

          <button
            onClick={() => setShowRecycleBin(true)}
            className="bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 px-3 py-2 rounded-xl flex items-center gap-2 transition-colors shadow-sm text-sm font-bold"
            title="مشاهده و بازیابی مشتریان حذف شده"
          >
            <RotateCcw size={16} className="text-amber-600" />
            <span>سطل بازیافت</span>
          </button>

          <button
            onClick={syncFromBot}
            disabled={isLocked("sync-bot")}
            className="bg-indigo-50 border border-indigo-200 text-indigo-700 px-3 py-2 rounded-xl flex items-center gap-2 hover:bg-indigo-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm text-sm font-bold"
            title="مخاطبینی که در ربات استارت زده‌اند را به لیست مشتریان اضافه می‌کند"
          >
            <Bot size={18} /> {isLocked("sync-bot") ? "در حال دریافت..." : "دریافت از ربات"}
          </button>
          <button
            onClick={exportToExcel}
            className="bg-white border border-slate-200 text-slate-700 px-3 py-2 rounded-xl flex items-center gap-2 hover:bg-slate-50 transition-colors shadow-sm text-sm"
          >
            <Download size={18} /> خروجی اکسل
          </button>

          <div className="relative group">
            <label className="bg-white border border-slate-200 text-slate-700 px-3 py-2 rounded-xl flex items-center gap-2 hover:bg-slate-50 transition-colors shadow-sm cursor-pointer text-sm">
              <Upload size={18} /> وارد کردن اکسل
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={importFromExcel}
              />
            </label>
            <div className="absolute top-full mt-2 w-64 bg-slate-800 text-white text-xs p-3 rounded-lg shadow-xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-50 right-0">
              <p className="font-bold mb-2 text-emerald-400">
                راهنمای آپلود فایل اکسل:
              </p>
              <ul className="space-y-1 text-slate-200 list-disc list-inside">
                <li>سطر اول فایل باید شامل عناوین زیر باشد:</li>
                <li className="text-emerald-300 font-mono">
                  نام و نام خانوادگی
                </li>
                <li className="text-emerald-300 font-mono">موبایل</li>
                <li className="text-emerald-300 font-mono">کد ملی</li>
                <li>فایل پشتیبانی شده: xlsx, csv</li>
              </ul>
            </div>
          </div>
          <button
            onClick={() => {
              setFormData(initialCustomerForm);
              setIsModalOpen(true);
            }}
            className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl flex items-center justify-center gap-2 transition-colors font-bold shadow-sm shadow-emerald-600/20 text-sm"
          >
            <Plus size={20} />
            افزودن مشتری
          </button>
        </div>
      </div>

      {/* نوار جستجوی پیشرفته با امکان جستجوی کد ملی، موبایل و نام */}
      <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 space-y-3">
        <div className="flex items-center gap-3 focus-within:ring-2 focus-within:ring-emerald-500 rounded-xl px-2 py-1 transition-all">
          <Search size={22} className="text-slate-400 shrink-0" />
          <input
            type="text"
            placeholder="جستجوی هوشمند بر اساس نام، شماره موبایل یا کد ملی..."
            className="flex-1 bg-transparent border-none focus:outline-none text-slate-700 placeholder:text-slate-400 text-sm font-medium"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              onClick={() => setSearch("")}
              className="text-xs text-slate-400 hover:text-slate-600 bg-slate-100 hover:bg-slate-200 px-2 py-1 rounded-md"
            >
              پاک کردن
            </button>
          )}
          <button 
            onClick={() => setIsAdvancedSearchOpen(!isAdvancedSearchOpen)}
            className={`text-xs px-3 py-1.5 rounded-md border font-bold flex items-center gap-1.5 transition-colors ${
              isAdvancedSearchOpen || agentFilter || dealTypeFilter !== 'all' || minAmount || maxAmount || fromDate || toDate
                ? 'bg-emerald-50 text-emerald-700 border-emerald-300' 
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Filter size={14} />
            <span>جستجوی پیشرفته</span>
            {(agentFilter || dealTypeFilter !== 'all' || minAmount || maxAmount || fromDate || toDate) && (
              <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
            )}
          </button>
        </div>

        {isAdvancedSearchOpen && (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 animate-in slide-in-from-top-2">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">نام مشاور / مباشر مرتبط:</label>
              <select
                value={agentFilter}
                onChange={(e) => setAgentFilter(e.target.value)}
                className="w-full text-xs border-slate-200 rounded-lg p-2 focus:ring-2 focus:ring-emerald-500 outline-none border bg-white"
              >
                <option value="">همه مشاوران و مباشرین</option>
                {availableAgents.map((agent) => (
                  <option key={agent} value={agent}>{agent}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">نوع معامله قرارداد:</label>
              <select
                value={dealTypeFilter}
                onChange={(e) => setDealTypeFilter(e.target.value as any)}
                className="w-full text-xs border-slate-200 rounded-lg p-2 focus:ring-2 focus:ring-emerald-500 outline-none border bg-white"
              >
                <option value="all">همه انواع معاملات</option>
                <option value="sale">خرید و فروش (مشتریان خریدار/فروشنده)</option>
                <option value="rent">رهن و اجاره (مشتریان موجر/مستاجر)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">تاریخ قرارداد / ثبت (از تاریخ):</label>
              <DatePicker 
                calendar={persian} 
                locale={persian_fa} 
                format="YYYY/MM/DD" 
                value={fromDate} 
                onChange={(dateObject) => setFromDate(dateObject ? dateObject.format() : '')} 
                inputClass="w-full border border-slate-200 rounded-lg p-2 text-center font-mono text-xs bg-white focus:ring-2 focus:ring-emerald-500 outline-none" 
                placeholder="1404/01/01" 
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">تاریخ قرارداد / ثبت (تا تاریخ):</label>
              <DatePicker 
                calendar={persian} 
                locale={persian_fa} 
                format="YYYY/MM/DD" 
                value={toDate} 
                onChange={(dateObject) => setToDate(dateObject ? dateObject.format() : '')} 
                inputClass="w-full border border-slate-200 rounded-lg p-2 text-center font-mono text-xs bg-white focus:ring-2 focus:ring-emerald-500 outline-none" 
                placeholder="1404/12/29" 
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">حداقل مبلغ تراکنش (تومان):</label>
              <input 
                type="number" 
                value={minAmount} 
                onChange={e => setMinAmount(e.target.value)} 
                placeholder="مثلا 1000000" 
                className="w-full text-xs border-slate-200 rounded-lg p-2 focus:ring-2 focus:ring-emerald-500 outline-none border bg-white" 
              />
            </div>

            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="block text-xs font-bold text-slate-600 mb-1">حداکثر مبلغ تراکنش:</label>
                <input 
                  type="number" 
                  value={maxAmount} 
                  onChange={e => setMaxAmount(e.target.value)} 
                  placeholder="مثلا 50000000" 
                  className="w-full text-xs border-slate-200 rounded-lg p-2 focus:ring-2 focus:ring-emerald-500 outline-none border bg-white" 
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setAgentFilter('');
                  setDealTypeFilter('all');
                  setMinAmount('');
                  setMaxAmount('');
                  setFromDate('');
                  setToDate('');
                  setStatusFilter('all');
                }}
                className="py-2 px-3 rounded-lg text-xs font-bold text-slate-600 bg-slate-200 hover:bg-slate-300 transition-colors whitespace-nowrap"
              >
                پاکسازی فیلترها
              </button>
            </div>
          </div>
        )}

        {search.trim() && (
          <div className="flex items-center justify-between text-xs text-slate-600 bg-slate-50 px-3 py-2 rounded-lg border border-slate-100">
            <span>
              نتایج مشابه یافت شده برای «
              <strong className="text-emerald-700">{search}</strong>»:
            </span>
            <span className="font-bold text-emerald-800">
              {toPersianDigits(customers?.length || 0)} مشتری
            </span>
          </div>
        )}

        {/* فیلترهای سریع رنگی وضعیت مشتریان بر اساس درخواست کاربر */}
        <div className="flex items-center gap-2 flex-wrap pt-1 border-t border-slate-100 text-xs">
          <span className="text-slate-400 font-medium flex items-center gap-1">
            <Filter size={14} /> فیلتر وضعیت:
          </span>

          <button
            onClick={() => setStatusFilter("all")}
            className={`px-3 py-1.5 rounded-lg font-bold transition-all ${
              statusFilter === "all"
                ? "bg-slate-800 text-white shadow-xs"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            همه مشتریان ({toPersianDigits(counts.all)})
          </button>

          <button
            onClick={() => setStatusFilter("uncollected_cheque")}
            className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition-all ${
              statusFilter === "uncollected_cheque"
                ? "bg-red-600 text-white ring-2 ring-red-300 shadow-xs"
                : "bg-red-50 text-red-700 border border-red-200 hover:bg-red-100"
            }`}
            title="اشخاص دارای چک وصول نشده (رنگ قرمز)"
          >
            <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse"></span>
            چک وصول‌نشده ({toPersianDigits(counts.uncollected_cheque)})
          </button>

          <button
            onClick={() => setStatusFilter("debt")}
            className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition-all ${
              statusFilter === "debt"
                ? "bg-amber-600 text-white ring-2 ring-amber-300 shadow-xs"
                : "bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100"
            }`}
            title="افرادی که بدهی دارند (رنگ نارنجی)"
          >
            <span className="w-2 h-2 rounded-full bg-amber-500"></span>
            دارای بدهی ({toPersianDigits(counts.debt)})
          </button>

          <button
            onClick={() => setStatusFilter("landlord")}
            className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition-all ${
              statusFilter === "landlord"
                ? "bg-slate-700 text-white ring-2 ring-slate-300 shadow-xs"
                : "bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200"
            }`}
            title="اشخاصی که موجر هستند (هایلایت توسی)"
          >
            <span className="w-2 h-2 rounded-full bg-slate-400"></span>
            موجران ({toPersianDigits(counts.landlord)})
          </button>

          <button
            onClick={() => setStatusFilter("buyer_landlord")}
            className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition-all ${
              statusFilter === "buyer_landlord"
                ? "bg-emerald-700 text-white ring-2 ring-emerald-300 shadow-xs"
                : "bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100"
            }`}
            title="خریداران و موجران (هایلایت سبز کمرنگ)"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
            خریداران و موجران ({toPersianDigits(counts.buyer_landlord)})
          </button>

          <button
            onClick={() => setOnlyStarredFilter(!onlyStarredFilter)}
            className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition-all ${
              onlyStarredFilter
                ? "bg-amber-500 text-white ring-2 ring-amber-300 shadow-xs"
                : "bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100"
            }`}
            title="نمایش فقط مشتریان ستاره‌دار و منتخب"
          >
            <Star size={13} className={onlyStarredFilter ? "fill-white text-white" : "fill-amber-400 text-amber-500"} />
            <span>ستاره‌دارها ({toPersianDigits((allCustomers || []).filter(c => c.isStarred).length)})</span>
          </button>

          {allCustomerTags.length > 0 && (
            <div className="flex items-center gap-1 mr-auto">
              <Tag size={13} className="text-slate-400" />
              <select
                value={tagFilter}
                onChange={(e) => setTagFilter(e.target.value)}
                className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-2 py-1 rounded-lg font-bold border border-slate-200 text-xs focus:outline-none cursor-pointer"
              >
                <option value="all">همه برچسب‌ها</option>
                {allCustomerTags.map(t => (
                  <option key={t} value={t}>برچسب: {t}</option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* جدول مشتریان با ارقام فارسی و تفکیک رنگی وضعیت (Desktop) و کارت‌های موبایل */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        {/* Desktop View */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-right">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="p-4 w-12 text-center">
                  <input
                    type="checkbox"
                    className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    checked={Boolean(
                      customers &&
                      customers.length > 0 &&
                      customers.every(c => selectedCustomers.includes(c.id as number))
                    )}
                    onChange={(e) => {
                      if (e.target.checked && customers) {
                        setSelectedCustomers(
                          customers.map((c) => c.id as number),
                        );
                      } else {
                        setSelectedCustomers([]);
                      }
                    }}
                  />
                </th>
                <th className="p-4 font-bold text-sm">نام و نام خانوادگی</th>
                <th className="p-4 font-bold text-sm">نقش و وضعیت مالی</th>
                <th className="p-4 font-bold text-sm">کد ملی</th>
                <th className="p-4 font-bold text-sm">موبایل اصلی</th>
                <th className="p-4 font-bold text-sm">تاریخ تولد</th>
                <th className="p-4 font-bold text-sm text-center">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {customers?.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="p-8 text-center text-slate-400 text-sm"
                  >
                    {search || statusFilter !== "all"
                      ? "هیچ مشتری با این مشخصات یافت نشد"
                      : "هنوز مشتری ثبت نشده است"}
                  </td>
                </tr>
              ) : (
                customers?.map((customer) => {
                  const st = getCustomerStatus(customer);

                  // تعیین رنگ سطر طبق درخواست کاربر:
                  // چک وصول نشده: قرمز
                  // بدهی: نارنجی
                  // خریدار: سبز کمرنگ
                  // موجر: هایلایت توسی
                  let rowColorClass = "hover:bg-slate-50/80 transition-colors";
                  if (st.hasUncollectedCheque) {
                    rowColorClass =
                      "bg-red-50/40 hover:bg-red-50/70 border-r-4 border-r-red-500 transition-colors";
                  } else if (st.hasDebt) {
                    rowColorClass =
                      "bg-amber-50/40 hover:bg-amber-50/70 border-r-4 border-r-amber-500 transition-colors";
                  } else if (st.isBuyer) {
                    rowColorClass =
                      "bg-emerald-50/30 hover:bg-emerald-50/60 border-r-4 border-r-emerald-400 transition-colors";
                  } else if (st.isLandlord) {
                    rowColorClass =
                      "bg-slate-100/60 hover:bg-slate-200/50 border-r-4 border-r-slate-400 transition-colors";
                  }

                  return (
                    <tr key={customer.id} className={rowColorClass}>
                      <td className="p-4 text-center">
                        <input
                          type="checkbox"
                          className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                          checked={selectedCustomers.includes(
                            customer.id as number,
                          )}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedCustomers([
                                ...selectedCustomers,
                                customer.id as number,
                              ]);
                            } else {
                              setSelectedCustomers(
                                selectedCustomers.filter(
                                  (id) => id !== customer.id,
                                ),
                              );
                            }
                          }}
                        />
                      </td>
                      <td className="p-4 text-slate-800 font-bold text-sm">
                        <div className="flex items-start gap-2">
                          <button
                            type="button"
                            onClick={(e) => handleToggleStar(customer, e)}
                            className="p-1 rounded-lg hover:bg-slate-100 transition-colors mt-0.5"
                            title={customer.isStarred ? "حذف از ستاره‌دارها" : "افزودن به مشتریان ستاره‌دار"}
                          >
                            <Star
                              size={17}
                              className={customer.isStarred ? "fill-amber-400 text-amber-500" : "text-slate-300 hover:text-amber-400"}
                            />
                          </button>
                          <div>
                            <div className="flex items-center gap-1.5">
                              {customer.fullName}
                              {st.hasUncollectedCheque && (
                                <span
                                  className="w-2 h-2 rounded-full bg-red-500"
                                  title="دارای چک وصول‌نشده"
                                ></span>
                              )}
                              {st.hasDebt && !st.hasUncollectedCheque && (
                                <span
                                  className="w-2 h-2 rounded-full bg-amber-500"
                                  title="دارای بدهی مالی"
                                ></span>
                              )}
                            </div>
                            {/* برچسب‌های مشتری */}
                            <div className="flex items-center gap-1 flex-wrap mt-1">
                              {(customer.tags || []).map((t) => (
                                <span
                                  key={t}
                                  className="inline-flex items-center gap-0.5 bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] px-1.5 py-0.2 rounded-md font-medium"
                                >
                                  <Tag size={9} />
                                  {t}
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveTag(customer.id as number, t)}
                                    className="text-indigo-400 hover:text-rose-500 mr-0.5"
                                  >
                                    ×
                                  </button>
                                </span>
                              ))}
                              <input
                                type="text"
                                placeholder="+ برچسب..."
                                value={tagInputMap[customer.id as number] || ''}
                                onChange={(e) => setTagInputMap(prev => ({ ...prev, [customer.id as number]: e.target.value }))}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleAddTag(customer.id as number, tagInputMap[customer.id as number] || '');
                                  }
                                }}
                                className="text-[10px] bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 w-16 focus:w-24 transition-all outline-none"
                              />
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {/* چک وصول نشده با رنگ قرمز */}
                          {st.hasUncollectedCheque && (
                            <span
                              className="inline-flex items-center gap-1 bg-red-100 text-red-800 border border-red-300 font-bold px-2 py-0.5 rounded-md text-xs shadow-2xs animate-pulse"
                              title="چک وصول نشده"
                            >
                              <AlertCircle size={13} className="text-red-600" />
                              چک وصول‌نشده
                            </span>
                          )}

                          {/* افراد دارای بدهی با رنگ نارنجی */}
                          {st.hasDebt && (
                            <span
                              className="inline-flex items-center gap-1 bg-amber-100 text-amber-900 border border-amber-300 font-bold px-2 py-0.5 rounded-md text-xs shadow-2xs"
                              title="دارای بدهی مالی"
                            >
                              <CreditCard
                                size={13}
                                className="text-amber-700"
                              />
                              بدهکار
                              {st.debtAmount
                                ? `: ${toPersianDigits(st.debtAmount.toLocaleString())} تومان`
                                : ""}
                            </span>
                          )}

                          {/* اشخاصی که موجر هستند با هایلایت توسی */}
                          {st.isLandlord && (
                            <span
                              className="inline-flex items-center gap-1 bg-slate-200 text-slate-800 border border-slate-300 font-bold px-2 py-0.5 rounded-md text-xs shadow-2xs"
                              title="موجر (هایلایت توسی)"
                            >
                              <Building2 size={13} className="text-slate-600" />
                              موجر
                            </span>
                          )}

                          {/* خریداران با رنگ هایلایت سبز کمرنگ */}
                          {st.isBuyer && (
                            <span
                              className="inline-flex items-center gap-1 bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold px-2 py-0.5 rounded-md text-xs shadow-2xs"
                              title="خریدار (هایلایت سبز کمرنگ)"
                            >
                              <UserCheck
                                size={13}
                                className="text-emerald-700"
                              />
                              خریدار
                            </span>
                          )}

                          {!st.hasUncollectedCheque &&
                            !st.hasDebt &&
                            !st.isLandlord &&
                            !st.isBuyer && (
                              <span className="text-xs text-slate-400">
                                عادی
                              </span>
                            )}
                        </div>
                      </td>
                      <td className="p-4 text-slate-600 font-mono text-sm">
                        {toPersianDigits(customer.nationalId) || "-"}
                      </td>
                      <td
                        className="p-4 text-slate-600 font-mono text-sm"
                        dir="ltr"
                      >
                        {toPersianDigits(customer.phone)}
                      </td>
                      <td className="p-4 text-slate-600 text-sm font-mono">
                        {toPersianDigits(customer.birthDate) || "-"}
                      </td>
                      <td className="p-4 flex justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setNotesTargetCustomer(customer);
                            setIsNotesModalOpen(true);
                          }}
                          className="relative text-slate-400 hover:text-purple-600 hover:bg-purple-50 p-2 rounded-lg transition-colors"
                          title="یادداشت‌های مشتری"
                        >
                          <MessageSquare size={18} />
                          {customer.notes && customer.notes.length > 0 && (
                            <span className="absolute -top-1 -right-1 bg-purple-600 text-white text-[9px] w-4 h-4 rounded-full flex items-center justify-center font-bold">
                              {toPersianDigits(customer.notes.length)}
                            </span>
                          )}
                        </button>
                        <a
                          href={`/accounting?tab=ledger`}
                          className="text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 p-2 rounded-lg transition-colors"
                          title="سرفصل و حسابداری مشتری"
                        >
                          <BookOpen size={18} />
                        </a>
                        <button
                          onClick={() => {
                            setSelectedCustomers([customer.id as number]);
                            setIsMessageModalOpen(true);
                          }}
                          className="text-slate-400 hover:text-blue-600 hover:bg-blue-50 p-2 rounded-lg transition-colors"
                          title="ارسال پیام"
                        >
                          <Send size={18} />
                        </button>
                        <button
                          onClick={() => {
                            setFormData(customer);
                            setIsModalOpen(true);
                          }}
                          className="text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 p-2 rounded-lg transition-colors"
                          title="ویرایش مشتری"
                        >
                          <Edit size={18} />
                        </button>
                        <button
                          onClick={() => handleDeleteClick(customer.id as number)}
                          className="text-slate-400 hover:text-red-600 hover:bg-red-50 p-2 rounded-lg transition-colors"
                          title="حذف مشتری"
                        >
                          <Trash2 size={18} />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile View: Customers Cards */}
        <div className="md:hidden divide-y divide-slate-100">
          {paginatedCustomers.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-xs">
              هیچ مشتری با این مشخصات یافت نشد.
            </div>
          ) : (
            paginatedCustomers.map((customer) => {
              const st = getCustomerStatus(customer);
              const isSelected = selectedCustomers.includes(customer.id as number);

              return (
                <div key={customer.id} className="p-4 space-y-3 bg-white">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                        checked={isSelected}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedCustomers([...selectedCustomers, customer.id as number]);
                          } else {
                            setSelectedCustomers(selectedCustomers.filter((id) => id !== customer.id));
                          }
                        }}
                      />
                      <div>
                        <span className="font-bold text-slate-800 text-sm">{customer.fullName}</span>
                        <div className="text-[10px] text-slate-400 font-mono">
                          کد ملی: {toPersianDigits(customer.nationalId) || '-'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      {st.hasUncollectedCheque && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-red-100 text-red-700 animate-pulse">
                          چک برگشتی
                        </span>
                      )}
                      {st.hasDebt && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">
                          بدهکار
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs bg-slate-50 p-2 rounded-xl">
                    <span className="text-slate-500">شماره تماس:</span>
                    <span className="font-mono font-bold text-slate-800" dir="ltr">{toPersianDigits(customer.phone)}</span>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                    <div className="flex gap-1">
                      <button
                        onClick={() => {
                          setSelectedCustomers([customer.id as number]);
                          setIsMessageModalOpen(true);
                        }}
                        className="bg-blue-50 text-blue-600 hover:bg-blue-100 px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1"
                      >
                        <Send size={13} />
                        پیام
                      </button>
                      <button
                        onClick={() => {
                          setFormData(customer);
                          setIsModalOpen(true);
                        }}
                        className="bg-emerald-50 text-emerald-700 hover:bg-emerald-100 px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1"
                      >
                        <Edit size={13} />
                        ویرایش
                      </button>
                    </div>
                    <button
                      onClick={() => handleDeleteClick(customer.id as number)}
                      className="text-slate-400 hover:text-red-600 p-1.5"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Pagination Controls */}
        <div className="p-4 border-t border-slate-100 flex flex-col md:flex-row items-center justify-between gap-4 bg-slate-50 rounded-b-xl">
          <div className="flex flex-col md:flex-row items-center gap-3 text-sm text-slate-600">
            <div className="flex items-center gap-2">
              <span>تعداد نمایش:</span>
              <select
                className="border border-slate-200 rounded-lg p-1.5 bg-white outline-none focus:border-emerald-500 font-mono text-sm"
                value={pageSize === "all" ? "all" : pageSize}
                onChange={(e) => {
                  const val = e.target.value;
                  setPageSize(val === "all" ? "all" : Number(val));
                }}
              >
                <option value={10}>۱۰ عددی</option>
                <option value={50}>۵۰ عددی</option>
                <option value="all">نمایش همه</option>
              </select>
            </div>
            <span className="md:mr-4 font-mono">
              نمایش {(currentPage - 1) * (pageSize === "all" ? filteredCustomers.length : pageSize as number) + (filteredCustomers.length > 0 ? 1 : 0)} تا {pageSize === "all" ? filteredCustomers.length : Math.min(currentPage * (pageSize as number), filteredCustomers.length)} از {filteredCustomers.length} مشتری
            </span>
          </div>

          {pageSize !== "all" && totalPages > 1 && (
            <div className="flex items-center gap-1" dir="ltr">
              <button
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="p-1.5 px-3 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed font-medium text-xs transition-colors"
              >
                قبلی
              </button>
              
              <div className="flex items-center gap-1 mx-2">
                {[...Array(totalPages)].map((_, i) => {
                  if (
                    totalPages > 5 &&
                    i !== 0 &&
                    i !== totalPages - 1 &&
                    Math.abs(currentPage - 1 - i) > 1
                  ) {
                    if (Math.abs(currentPage - 1 - i) === 2) return <span key={i} className="px-1 text-slate-400">...</span>;
                    return null;
                  }
                  
                  return (
                    <button
                      key={i}
                      onClick={() => setCurrentPage(i + 1)}
                      className={`w-8 h-8 rounded-lg text-sm font-bold transition-colors ${
                        currentPage === i + 1
                          ? "bg-emerald-600 text-white border-transparent"
                          : "border border-slate-200 text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      {i + 1}
                    </button>
                  );
                })}
              </div>

              <button
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="p-1.5 px-3 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed font-medium text-xs transition-colors"
              >
                بعدی
              </button>
            </div>
          )}
        </div>
      </div>

      {/* مدال ایجاد / ویرایش مشتری */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-xl border border-slate-200 animate-in zoom-in-95 max-h-[90vh] overflow-y-auto">
            <h3 className="text-xl font-bold mb-6 text-slate-800 flex items-center gap-2">
              <span className="w-1.5 h-6 bg-emerald-500 rounded-full"></span>
              {formData.id ? "ویرایش اطلاعات مشتری" : "افزودن مشتری جدید"}
            </h3>

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                    نام و نام خانوادگی *
                  </label>
                  <input
                    type="text"
                    required
                    className="w-full border border-slate-200 bg-slate-50 rounded-xl p-3 focus:ring-2 focus:ring-emerald-500 outline-none transition-all text-sm"
                    value={formData.fullName || ""}
                    onChange={(e) =>
                      setFormData({ ...formData, fullName: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                    کد ملی (۱۰ رقم)
                  </label>
                  <input
                    type="text"
                    maxLength={10}
                    className="w-full border border-slate-200 bg-slate-50 rounded-xl p-3 focus:ring-2 focus:ring-emerald-500 outline-none transition-all font-mono text-sm"
                    value={formData.nationalId || ""}
                    onChange={(e) =>
                      setFormData({ ...formData, nationalId: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                    موبایل اصلی (۱۱ رقم) *
                  </label>
                  <input
                    type="tel"
                    dir="ltr"
                    required
                    className="w-full border border-slate-200 bg-slate-50 rounded-xl p-3 focus:ring-2 focus:ring-emerald-500 outline-none transition-all font-mono text-right text-sm"
                    placeholder="0912..."
                    value={formData.phone || ""}
                    onChange={(e) =>
                      setFormData({ ...formData, phone: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                    موبایل دوم / تلفن ثابت
                  </label>
                  <input
                    type="tel"
                    dir="ltr"
                    className="w-full border border-slate-200 bg-slate-50 rounded-xl p-3 focus:ring-2 focus:ring-emerald-500 outline-none transition-all font-mono text-right text-sm"
                    value={formData.phone2 || ""}
                    onChange={(e) =>
                      setFormData({ ...formData, phone2: e.target.value })
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                    تاریخ تولد
                  </label>
                  <div className="w-full">
                    <DatePicker
                      calendar={persian}
                      locale={persian_fa}
                      value={formData.birthDate || ""}
                      onChange={(date: any) =>
                        setFormData({
                          ...formData,
                          birthDate: date ? date.format("YYYY/MM/DD") : "",
                        })
                      }
                      inputClass="w-full border border-slate-200 bg-slate-50 rounded-xl p-3 focus:ring-2 focus:ring-emerald-500 outline-none text-sm"
                      placeholder="انتخاب تاریخ تولد"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                    تاریخ انعقاد قرارداد
                  </label>
                  <div className="w-full">
                    <DatePicker
                      calendar={persian}
                      locale={persian_fa}
                      value={formData.contractStartDate || ""}
                      onChange={(date: any) => {
                        const sDate = date ? date.format("YYYY/MM/DD") : "";
                        let eDate = "";
                        if (sDate) {
                          try {
                            eDate = moment(sDate, "jYYYY/jMM/jDD")
                              .add(1, "jYear")
                              .format("jYYYY/jMM/jDD");
                          } catch (err) {
                            eDate = "";
                          }
                        }
                        setFormData({
                          ...formData,
                          contractStartDate: sDate,
                          contractEndDate: eDate,
                        });
                      }}
                      inputClass="w-full border border-slate-200 bg-slate-50 rounded-xl p-3 focus:ring-2 focus:ring-emerald-500 outline-none text-sm"
                      placeholder="انتخاب تاریخ انعقاد"
                    />
                  </div>
                  {formData.contractEndDate && (
                    <p className="text-[11px] text-emerald-700 font-bold mt-1 font-mono">
                      اتمام ۱ ساله: {toPersianDigits(formData.contractEndDate)}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                    روز موعد اجاره در هر ماه
                  </label>
                  <select
                    className="w-full border border-slate-200 bg-slate-50 rounded-xl p-3 focus:ring-2 focus:ring-emerald-500 outline-none text-sm font-mono"
                    value={formData.rentDueDay || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        rentDueDay: e.target.value
                          ? Number(e.target.value)
                          : undefined,
                      })
                    }
                  >
                    <option value="">انتخاب روز ماه (۱ الی ۳۱)</option>
                    {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => (
                      <option key={day} value={day}>
                        روز {toPersianDigits(day)} هر ماه (ارسال ۱ روز قبل)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* انتخاب نقش مشتری و وضعیت مالی طبق درخواست کاربر */}
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-2">
                    نقش مشتری در معاملات:
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      {
                        role: "موجر",
                        label: "موجر (هایلایت توسی)",
                        colorClass:
                          "bg-slate-100 text-slate-800 border-slate-300 peer-checked:bg-slate-700 peer-checked:text-white",
                      },
                      {
                        role: "خریدار",
                        label: "خریدار (سبز کمرنگ)",
                        colorClass:
                          "bg-emerald-50 text-emerald-800 border-emerald-300 peer-checked:bg-emerald-700 peer-checked:text-white",
                      },
                      {
                        role: "مستأجر",
                        label: "مستأجر",
                        colorClass:
                          "bg-blue-50 text-blue-800 border-blue-200 peer-checked:bg-blue-600 peer-checked:text-white",
                      },
                      {
                        role: "فروشنده",
                        label: "فروشنده",
                        colorClass:
                          "bg-purple-50 text-purple-800 border-purple-200 peer-checked:bg-purple-600 peer-checked:text-white",
                      },
                    ].map((item) => {
                      const isChecked = (formData.roles || []).includes(
                        item.role,
                      );
                      return (
                        <label
                          key={item.role}
                          className="flex items-center gap-2 p-2 border rounded-lg cursor-pointer bg-white hover:border-slate-400 transition-all text-xs font-medium"
                        >
                          <input
                            type="checkbox"
                            className="rounded text-emerald-600 focus:ring-emerald-500 w-4 h-4"
                            checked={isChecked}
                            onChange={(e) => {
                              const currentRoles = formData.roles || [];
                              const newRoles = e.target.checked
                                ? [...currentRoles, item.role]
                                : currentRoles.filter((r) => r !== item.role);

                              let newType = formData.customerType;
                              if (newRoles.includes("موجر"))
                                newType = "landlord";
                              else if (newRoles.includes("خریدار"))
                                newType = "buyer";
                              else if (newRoles.includes("مستأجر"))
                                newType = "tenant";
                              else if (newRoles.includes("فروشنده"))
                                newType = "seller";

                              setFormData({
                                ...formData,
                                roles: newRoles,
                                customerType: newType,
                              });
                            }}
                          />
                          <span>{item.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200/80 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex items-center gap-2.5 p-2.5 bg-red-50/70 border border-red-200 rounded-xl cursor-pointer hover:bg-red-50 transition-colors">
                    <input
                      type="checkbox"
                      className="rounded text-red-600 focus:ring-red-500 w-4 h-4"
                      checked={Boolean(formData.hasUncollectedCheque)}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          hasUncollectedCheque: e.target.checked,
                        })
                      }
                    />
                    <div className="text-xs">
                      <span className="font-bold text-red-700 block">
                        دارای چک وصول‌نشده (رنگ قرمز)
                      </span>
                      <span className="text-[10px] text-red-500">
                        علامت‌گذاری با رنگ قرمز در لیست مشتریان
                      </span>
                    </div>
                  </label>

                  <label className="flex items-center gap-2.5 p-2.5 bg-amber-50/70 border border-amber-200 rounded-xl cursor-pointer hover:bg-amber-50 transition-colors">
                    <input
                      type="checkbox"
                      className="rounded text-amber-600 focus:ring-amber-500 w-4 h-4"
                      checked={Boolean(formData.hasDebt)}
                      onChange={(e) =>
                        setFormData({ ...formData, hasDebt: e.target.checked })
                      }
                    />
                    <div className="text-xs">
                      <span className="font-bold text-amber-800 block">
                        دارای بدهی مالی (رنگ نارنجی)
                      </span>
                      <span className="text-[10px] text-amber-600">
                        علامت‌گذاری با رنگ نارنجی در لیست مشتریان
                      </span>
                    </div>
                  </label>
                </div>

                {formData.hasDebt && (
                  <div className="pt-1 animate-in fade-in">
                    <label className="block text-xs font-bold text-amber-900 mb-1">
                      مبلغ بدهی به تومان:
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      placeholder="مبلغ بدهی..."
                      className="w-full border border-amber-200 bg-white rounded-xl p-2.5 text-right font-mono text-sm focus:ring-2 focus:ring-amber-500 outline-none"
                      value={
                        formData.debtAmount
                          ? toPersianDigits(formData.debtAmount.toString())
                          : ""
                      }
                      onChange={(e) => {
                        const val =
                          parseInt(
                            toEnglishDigits(e.target.value).replace(/\D/g, ""),
                          ) || 0;
                        setFormData({ ...formData, debtAmount: val });
                      }}
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 py-2">
                <input
                  type="checkbox"
                  id="autoSend"
                  className="w-4 h-4 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500 cursor-pointer"
                  checked={Boolean(formData.autoSendMessages)}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      autoSendMessages: e.target.checked,
                    })
                  }
                />
                <label
                  htmlFor="autoSend"
                  className="text-sm font-bold text-slate-600 cursor-pointer"
                >
                  ارسال خودکار پیام‌های موعد (تولد، اتمام قرارداد و یادآوری
                  اجاره)
                </label>
              </div>

              <div className="grid grid-cols-3 gap-3 pt-2">
                <div>
                  <label className="block text-[10px] font-bold text-blue-500 uppercase tracking-wider mb-1.5">
                    Chat ID تلگرام
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2 text-left focus:ring-2 focus:ring-blue-500 outline-none transition-all text-xs font-mono"
                    value={formData.telegramId || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        telegramId: toEnglishDigits(e.target.value),
                      })
                    }
                    placeholder="123456789"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-orange-500 uppercase tracking-wider mb-1.5">
                    شناسه روبیکا
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2 text-left focus:ring-2 focus:ring-orange-500 outline-none transition-all text-xs font-mono"
                    value={formData.rubikaId || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        rubikaId: toEnglishDigits(e.target.value),
                      })
                    }
                    placeholder="@username"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-emerald-500 uppercase tracking-wider mb-1.5">
                    Chat ID بله
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2 text-left focus:ring-2 focus:ring-emerald-500 outline-none transition-all text-xs font-mono"
                    value={formData.baleId || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        baleId: toEnglishDigits(e.target.value),
                      })
                    }
                    placeholder="123456789"
                  />
                </div>
              </div>

              <div className="flex gap-3 pt-6 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 border border-slate-200 text-slate-600 rounded-xl py-3 hover:bg-slate-50 font-bold transition-colors"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={isLocked("save-customer")}
                  className="flex-1 bg-emerald-600 text-white rounded-xl py-3 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed font-bold shadow-sm shadow-emerald-600/20 transition-colors"
                >
                  {isLocked("save-customer") ? "در حال ذخیره..." : "ذخیره مشتری"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* مدال ارسال پیام همراه با پیش‌نمایش امضای املاک */}
      {isMessageModalOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl border border-slate-200 animate-in zoom-in-95 max-h-[90vh] overflow-y-auto">
            <h3 className="text-xl font-bold mb-4 text-slate-800 flex items-center gap-2">
              <span className="w-1.5 h-6 bg-blue-500 rounded-full"></span>
              ارسال پیام به مشتریان ({toPersianDigits(
                selectedCustomers.length,
              )}{" "}
              نفر)
            </h3>

            <div className="space-y-4">
              <div>
                <p className="text-xs font-medium text-blue-700 bg-blue-50 p-3 rounded-xl border border-blue-100 leading-relaxed">
                  نام مشتری به صورت خودکار در ابتدای پیام قرار می‌گیرد و اطلاعات
                  و آیدی‌های املاک مانند یک امضا در انتهای پیام درج خواهد شد.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5 flex justify-between items-center">
                  <span>متن اصلی پیام</span>
                  <span
                    className="text-[11px] text-blue-600 font-medium cursor-pointer hover:underline"
                    onClick={() =>
                      setMessageText(
                        settings?.defaultMessages?.businessCard || "",
                      )
                    }
                  >
                    کارت ویزیت
                  </span>
                </label>
                <textarea
                  className="w-full border border-slate-200 rounded-xl p-3 bg-slate-50 focus:ring-2 focus:ring-blue-500 outline-none min-h-[100px] text-sm"
                  placeholder="متن پیام خود را اینجا بنویسید..."
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                ></textarea>

                <div className="flex gap-2 mt-2 flex-wrap">
                  <button
                    onClick={() => {
                      const welcome =
                        settings?.defaultMessages?.welcome ||
                        "سلام 🌹\nبه سامانه هوشمند اطلاع‌رسانی {نام_املاک} خوش آمدید.\n\nجهت استفاده از خدمات، دریافت صورتحساب‌ها، فاکتورها و دسترسی به اطلاعات قراردادها در خدمت شما هستیم.";
                      setMessageText(formatTemplateMessage(welcome, settings));
                    }}
                    className="text-[11px] bg-indigo-50 text-indigo-700 font-bold px-2.5 py-1 rounded-lg hover:bg-indigo-100 border border-indigo-200"
                  >
                    خوش‌آمدگویی و معرفی ربات
                  </button>
                  <button
                    onClick={() =>
                      setMessageText(settings?.defaultMessages?.birthday || "")
                    }
                    className="text-[11px] bg-slate-100 px-2.5 py-1 rounded-lg text-slate-600 hover:bg-slate-200"
                  >
                    تبریک تولد
                  </button>
                  <button
                    onClick={() =>
                      setMessageText(
                        settings?.defaultMessages?.contractExpiry || "",
                      )
                    }
                    className="text-[11px] bg-slate-100 px-2.5 py-1 rounded-lg text-slate-600 hover:bg-slate-200"
                  >
                    اتمام قرارداد
                  </button>
                  <button
                    onClick={() =>
                      setMessageText(
                        settings?.defaultMessages?.rentPayment || "",
                      )
                    }
                    className="text-[11px] bg-slate-100 px-2.5 py-1 rounded-lg text-slate-600 hover:bg-slate-200"
                  >
                    اجاره بها
                  </button>
                  <button
                    onClick={() =>
                      setMessageText(settings?.defaultMessages?.chequeDue || "")
                    }
                    className="text-[11px] bg-slate-100 px-2.5 py-1 rounded-lg text-slate-600 hover:bg-slate-200"
                  >
                    وصول چک
                  </button>
                </div>
              </div>

              {/* پیش‌نمایش امضای املاک در انتهای پیام */}
              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                <div className="flex items-center gap-1.5 mb-1.5 text-emerald-700">
                  <CheckCircle2 size={16} />
                  <span className="text-xs font-bold">
                    امضای انتهای پیام (اطلاعات و آیدی‌های املاک):
                  </span>
                </div>
                <pre
                  className="text-[11px] text-slate-600 font-sans whitespace-pre-wrap leading-relaxed bg-white p-2.5 rounded-lg border border-slate-200"
                  dir="rtl"
                >
                  {getAgencySignature(settings) ||
                    "اطلاعات املاک جهت درج در امضا تنظیم نشده است."}
                </pre>
              </div>

              <div className="flex gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsMessageModalOpen(false)}
                  className="flex-1 border border-slate-200 text-slate-600 rounded-xl py-3 hover:bg-slate-50 font-bold transition-colors text-sm"
                >
                  انصراف
                </button>
                <button
                  onClick={handleSendMessage}
                  disabled={isLocked("send-msg") || isLocked("send-sms")}
                  className="flex-1 bg-blue-600 text-white rounded-xl py-3 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed font-bold shadow-sm shadow-blue-600/20 transition-colors flex justify-center items-center gap-2 text-sm"
                >
                  <Send size={18} /> {isLocked("send-msg") ? "در حال ارسال..." : "پیام‌رسان‌ها"}
                </button>
                <button
                  onClick={handleSendSms}
                  disabled={isLocked("send-sms") || isLocked("send-msg")}
                  className="flex-1 bg-emerald-600 text-white rounded-xl py-3 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed font-bold shadow-sm shadow-emerald-600/20 transition-colors flex justify-center items-center gap-2 text-sm"
                >
                  <Smartphone size={18} /> {isLocked("send-sms") ? "در حال ارسال..." : "پیامک (SMS)"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Delete Confirmation Modal */}
      {isDeleteModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm overflow-hidden shadow-xl animate-in zoom-in-95">
            <div className="p-6 text-center">
              <div className="w-16 h-16 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto mb-4">
                <Trash2 size={32} />
              </div>
              <h3 className="text-xl font-bold text-slate-800 mb-2">حذف مشتری</h3>
              <p className="text-slate-500 mb-6 text-sm">آیا از حذف این مشتری مطمئن هستید؟ این عمل غیرقابل بازگشت است.</p>
              <div className="flex gap-3">
                <button
                  onClick={() => setIsDeleteModalOpen(false)}
                  disabled={isLocked("delete-customer")}
                  className="flex-1 bg-slate-100 text-slate-700 py-3 rounded-xl font-bold hover:bg-slate-200 disabled:opacity-50 transition-colors"
                >
                  انصراف
                </button>
                <button
                  onClick={confirmDelete}
                  disabled={isLocked("delete-customer")}
                  className="flex-1 bg-red-600 text-white py-3 rounded-xl font-bold hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm shadow-red-600/20"
                >
                  {isLocked("delete-customer") ? "در حال حذف..." : "حذف"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Notes Modal */}
      <NotesModal
        isOpen={isNotesModalOpen}
        onClose={() => {
          setIsNotesModalOpen(false);
          setNotesTargetCustomer(null);
        }}
        targetType="customer"
        targetId={notesTargetCustomer?.id || 0}
        targetName={notesTargetCustomer?.fullName || ''}
        notes={notesTargetCustomer?.notes || []}
        onNotesUpdated={(updatedNotes) => {
          if (notesTargetCustomer?.id) {
            setNotesTargetCustomer(prev => prev ? { ...prev, notes: updatedNotes } : null);
          }
        }}
      />

      {/* Recycle Bin Modal */}
      <RecycleBinModal
        isOpen={showRecycleBin}
        onClose={() => setShowRecycleBin(false)}
        defaultFilter="customer"
      />
    </div>
  );
};

export default Customers;
