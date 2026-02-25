(() => {
  "use strict";

  const STORAGE_KEY = "my_library_books";
  const STATUS = {
    ALL: "ALL",
    READ: "READ",
    UNREAD: "UNREAD"
  };

  const elements = {
    form: document.getElementById("bookForm"),
    formTitle: document.getElementById("formTitle"),
    submitBtn: document.getElementById("submitBtn"),
    cancelEditBtn: document.getElementById("cancelEditBtn"),
    titleInput: document.getElementById("titleInput"),
    authorInput: document.getElementById("authorInput"),
    categoryInput: document.getElementById("categoryInput"),
    statusInput: document.getElementById("statusInput"),
    notesInput: document.getElementById("notesInput"),
    searchInput: document.getElementById("searchInput"),
    categoryFilter: document.getElementById("categoryFilter"),
    statusFilter: document.getElementById("statusFilter"),
    tabs: Array.from(document.querySelectorAll(".tab")),
    booksGrid: document.getElementById("booksGrid"),
    noResultsMessage: document.getElementById("noResultsMessage"),
    resultsInfo: document.getElementById("resultsInfo"),
    toastContainer: document.getElementById("toastContainer")
  };

  const state = {
    books: [],
    filters: {
      query: "",
      category: STATUS.ALL,
      status: STATUS.ALL
    },
    editingBookId: null
  };

  function loadBooks() {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      throw new Error("INVALID_STORED_BOOKS");
    }

    return parsed
      .map((item) => sanitizeBook(item))
      .filter((item) => item !== null)
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  function saveBooks(books) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(books));
  }

  function addBook(payload) {
    const cleanBook = sanitizeBook({
      ...payload,
      id: payload.id || createBookId(),
      createdAt: payload.createdAt || Date.now()
    });

    if (!cleanBook) {
      return { success: false, reason: "invalid" };
    }

    if (isDuplicateBook(cleanBook.title, cleanBook.author)) {
      return { success: false, reason: "duplicate" };
    }

    const nextBooks = [cleanBook, ...state.books];

    try {
      saveBooks(nextBooks);
      state.books = nextBooks;
      return { success: true, book: cleanBook };
    } catch (error) {
      return { success: false, reason: isQuotaExceededError(error) ? "quota" : "storage" };
    }
  }

  function updateBook(id, payload) {
    const index = state.books.findIndex((book) => book.id === id);
    if (index === -1) {
      return { success: false, reason: "not_found" };
    }

    const current = state.books[index];
    const merged = sanitizeBook({
      ...current,
      ...payload,
      id: current.id,
      createdAt: current.createdAt
    });

    if (!merged) {
      return { success: false, reason: "invalid" };
    }

    if (isDuplicateBook(merged.title, merged.author, id)) {
      return { success: false, reason: "duplicate" };
    }

    const nextBooks = [...state.books];
    nextBooks[index] = merged;

    try {
      saveBooks(nextBooks);
      state.books = nextBooks;
      return { success: true, book: merged };
    } catch (error) {
      return { success: false, reason: isQuotaExceededError(error) ? "quota" : "storage" };
    }
  }

  function deleteBook(id) {
    const nextBooks = state.books.filter((book) => book.id !== id);
    if (nextBooks.length === state.books.length) {
      return { success: false, reason: "not_found" };
    }

    try {
      saveBooks(nextBooks);
      state.books = nextBooks;
      return { success: true };
    } catch (error) {
      return { success: false, reason: isQuotaExceededError(error) ? "quota" : "storage" };
    }
  }

  function toggleStatus(id) {
    const book = state.books.find((item) => item.id === id);
    if (!book) {
      return { success: false, reason: "not_found" };
    }

    const nextStatus = book.status === STATUS.READ ? STATUS.UNREAD : STATUS.READ;
    return updateBook(id, { status: nextStatus });
  }

  function applyFilters() {
    const query = normalizeForSearch(state.filters.query);
    const category = normalizeForSearch(state.filters.category);

    return state.books.filter((book) => {
      const matchesQuery =
        !query ||
        normalizeForSearch(`${book.title} ${book.author} ${book.notes}`).includes(query);
      const matchesCategory =
        state.filters.category === STATUS.ALL || normalizeForSearch(book.category) === category;
      const matchesStatus =
        state.filters.status === STATUS.ALL || book.status === state.filters.status;

      return matchesQuery && matchesCategory && matchesStatus;
    });
  }

  function renderBooks() {
    const filteredBooks = applyFilters();
    elements.booksGrid.textContent = "";

    if (filteredBooks.length === 0) {
      elements.noResultsMessage.classList.remove("hidden");
      elements.noResultsMessage.textContent = "لا يوجد كتاب مطابق";
    } else {
      elements.noResultsMessage.classList.add("hidden");
      filteredBooks.forEach((book) => {
        elements.booksGrid.append(createBookCard(book));
      });
    }

    const totalBooks = state.books.length;
    const hasQuery = normalizeText(state.filters.query).length > 0;

    if (hasQuery) {
      elements.resultsInfo.textContent = `نتائج البحث: ${filteredBooks.length} كتاب`;
    } else {
      elements.resultsInfo.textContent = `إجمالي الكتب: ${totalBooks} | المعروض: ${filteredBooks.length}`;
    }
  }

  function createBookCard(book) {
    const card = document.createElement("article");
    card.className = "book-card";
    card.dataset.id = book.id;

    const title = document.createElement("h3");
    title.textContent = book.title;

    const meta = document.createElement("div");
    meta.className = "book-meta";
    meta.append(
      createMetaLine("المؤلف", book.author || "غير محدد"),
      createMetaLine("القسم", book.category)
    );

    const statusBadge = document.createElement("span");
    statusBadge.className = `status-badge ${book.status === STATUS.READ ? "read" : "unread"}`;
    statusBadge.textContent = book.status === STATUS.READ ? "مقروء" : "غير مقروء";
    meta.append(statusBadge);

    const notes = document.createElement("p");
    notes.className = "book-notes";
    notes.textContent = book.notes || "لا توجد ملاحظات";

    const actions = document.createElement("div");
    actions.className = "book-actions";

    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.dataset.action = "toggle";
    toggleBtn.textContent = book.status === STATUS.READ ? "لم أقرأه" : "قرأته";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.dataset.action = "edit";
    editBtn.textContent = "تعديل";

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.dataset.action = "delete";
    deleteBtn.className = "delete-btn";
    deleteBtn.textContent = "حذف";

    actions.append(toggleBtn, editBtn, deleteBtn);
    card.append(title, meta, notes, actions);

    return card;
  }

  function createMetaLine(label, value) {
    const line = document.createElement("p");
    line.textContent = `${label}: ${value}`;
    return line;
  }

  function syncCategoryFilter() {
    const categories = Array.from(
      new Set(
        state.books
          .map((book) => normalizeText(book.category))
          .filter((value) => value.length > 0)
      )
    ).sort((a, b) => a.localeCompare(b, "ar"));

    const previousValue = state.filters.category;
    elements.categoryFilter.textContent = "";

    const allOption = document.createElement("option");
    allOption.value = STATUS.ALL;
    allOption.textContent = "الكل";
    elements.categoryFilter.append(allOption);

    categories.forEach((category) => {
      const option = document.createElement("option");
      option.value = category;
      option.textContent = category;
      elements.categoryFilter.append(option);
    });

    const canRestore =
      previousValue === STATUS.ALL || categories.includes(previousValue);
    state.filters.category = canRestore ? previousValue : STATUS.ALL;
    elements.categoryFilter.value = state.filters.category;
  }

  function setStatusFilter(status) {
    const nextStatus = [STATUS.ALL, STATUS.READ, STATUS.UNREAD].includes(status)
      ? status
      : STATUS.ALL;

    state.filters.status = nextStatus;
    elements.statusFilter.value = nextStatus;

    elements.tabs.forEach((tab) => {
      const isActive = tab.dataset.status === nextStatus;
      tab.classList.toggle("active", isActive);
      tab.setAttribute("aria-selected", String(isActive));
    });
  }

  function populateEditForm(book) {
    state.editingBookId = book.id;
    elements.formTitle.textContent = "تعديل كتاب";
    elements.submitBtn.textContent = "حفظ التعديل";
    elements.cancelEditBtn.classList.remove("hidden");

    elements.titleInput.value = book.title;
    elements.authorInput.value = book.author;
    elements.categoryInput.value = book.category;
    elements.statusInput.value = book.status;
    elements.notesInput.value = book.notes;

    elements.titleInput.focus();
  }

  function resetForm() {
    elements.form.reset();
    state.editingBookId = null;
    elements.formTitle.textContent = "إضافة كتاب جديد";
    elements.submitBtn.textContent = "إضافة الكتاب";
    elements.cancelEditBtn.classList.add("hidden");
  }

  function validateFormValues(values) {
    if (!values.title || !values.category || !values.status) {
      showToast("العنوان والقسم والحالة حقول إجبارية.", "error");
      return false;
    }

    if (![STATUS.READ, STATUS.UNREAD].includes(values.status)) {
      showToast("الحالة يجب أن تكون READ أو UNREAD.", "error");
      return false;
    }

    return true;
  }

  function getFormValues() {
    return {
      title: normalizeText(elements.titleInput.value),
      author: normalizeText(elements.authorInput.value),
      category: normalizeText(elements.categoryInput.value),
      status: normalizeText(elements.statusInput.value).toUpperCase(),
      notes: normalizeText(elements.notesInput.value)
    };
  }

  function handleSubmit(event) {
    event.preventDefault();
    const values = getFormValues();

    if (!validateFormValues(values)) {
      return;
    }

    let result;
    if (state.editingBookId) {
      result = updateBook(state.editingBookId, values);
      if (result.success) {
        showToast("تم تحديث الكتاب بنجاح.", "success");
      }
    } else {
      result = addBook(values);
      if (result.success) {
        showToast("تمت إضافة الكتاب بنجاح.", "success");
      }
    }

    if (!result.success) {
      showOperationError(result.reason);
      return;
    }

    resetForm();
    syncCategoryFilter();
    renderBooks();
  }

  function handleCardActions(event) {
    const button = event.target.closest("button[data-action]");
    if (!button) {
      return;
    }

    const card = button.closest(".book-card");
    if (!card) {
      return;
    }

    const { id } = card.dataset;
    const action = button.dataset.action;

    if (action === "toggle") {
      const result = toggleStatus(id);
      if (!result.success) {
        showOperationError(result.reason);
        return;
      }

      showToast("تم تبديل حالة القراءة.", "success");
      renderBooks();
      return;
    }

    if (action === "edit") {
      const book = state.books.find((item) => item.id === id);
      if (!book) {
        showToast("لم يتم العثور على الكتاب.", "error");
        return;
      }

      populateEditForm(book);
      return;
    }

    if (action === "delete") {
      const confirmed = window.confirm("هل أنت متأكد من حذف هذا الكتاب؟");
      if (!confirmed) {
        return;
      }

      const result = deleteBook(id);
      if (!result.success) {
        showOperationError(result.reason);
        return;
      }

      if (state.editingBookId === id) {
        resetForm();
      }

      syncCategoryFilter();
      renderBooks();
      showToast("تم حذف الكتاب.", "success");
    }
  }

  function sanitizeBook(raw) {
    if (!raw || typeof raw !== "object") {
      return null;
    }

    const title = normalizeText(raw.title);
    const category = normalizeText(raw.category);
    const status = normalizeText(raw.status).toUpperCase();

    if (!title || !category || ![STATUS.READ, STATUS.UNREAD].includes(status)) {
      return null;
    }

    return {
      id: normalizeText(raw.id) || createBookId(),
      title,
      author: normalizeText(raw.author),
      category,
      status,
      notes: normalizeText(raw.notes),
      createdAt: Number.isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : Date.now()
    };
  }

  function isDuplicateBook(title, author, excludeId) {
    const key = createDuplicateKey(title, author);

    return state.books.some((book) => {
      if (excludeId && book.id === excludeId) {
        return false;
      }

      return createDuplicateKey(book.title, book.author) === key;
    });
  }

  function createDuplicateKey(title, author) {
    return `${normalizeForCompare(title)}::${normalizeForCompare(author)}`;
  }

  function normalizeText(value) {
    return String(value || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function normalizeForSearch(value) {
    return normalizeText(value).toLowerCase();
  }

  function normalizeForCompare(value) {
    const text = normalizeText(value)
      .toLowerCase()
      .replace(/\u0640/g, "")
      .replace(/[\u064B-\u065F]/g, "")
      .replace(/[\u0300-\u036f]/g, "");

    return text.replace(/[^a-z0-9\u0600-\u06FF]/g, "");
  }

  function createBookId() {
    return `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  }

  function isQuotaExceededError(error) {
    return Boolean(
      error &&
        (error.name === "QuotaExceededError" ||
          error.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
          error.code === 22 ||
          error.code === 1014)
    );
  }

  function showOperationError(reason) {
    if (reason === "duplicate") {
      showToast("هذا الكتاب موجود مسبقًا (العنوان + المؤلف).", "error");
      return;
    }

    if (reason === "quota") {
      showToast("تعذر الحفظ: مساحة localStorage ممتلئة.", "error");
      return;
    }

    if (reason === "invalid") {
      showToast("بيانات الكتاب غير صالحة.", "error");
      return;
    }

    if (reason === "not_found") {
      showToast("تعذر العثور على الكتاب المطلوب.", "error");
      return;
    }

    showToast("حدث خطأ أثناء حفظ البيانات.", "error");
  }

  function showToast(message, type = "info") {
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.textContent = message;

    elements.toastContainer.append(toast);

    window.setTimeout(() => {
      toast.remove();
    }, 3200);
  }

  function attachEvents() {
    elements.form.addEventListener("submit", handleSubmit);
    elements.cancelEditBtn.addEventListener("click", resetForm);

    elements.searchInput.addEventListener("input", (event) => {
      state.filters.query = event.target.value;
      renderBooks();
    });

    elements.categoryFilter.addEventListener("change", (event) => {
      state.filters.category = event.target.value;
      renderBooks();
    });

    elements.statusFilter.addEventListener("change", (event) => {
      setStatusFilter(event.target.value);
      renderBooks();
    });

    elements.tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        setStatusFilter(tab.dataset.status || STATUS.ALL);
        renderBooks();
      });
    });

    elements.booksGrid.addEventListener("click", handleCardActions);
  }

  function init() {
    try {
      state.books = loadBooks();
    } catch (error) {
      state.books = [];
      showToast("تعذر قراءة الكتب المحفوظة. تم بدء قائمة جديدة.", "error");
    }

    setStatusFilter(STATUS.ALL);
    syncCategoryFilter();
    attachEvents();
    renderBooks();
  }

  init();
})();
