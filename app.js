const STORAGE_KEY = "estoqueClinico.v1";
const ACCESS_KEY = "estoqueClinico.access.v1";
const ACCOUNTS_RESET_VERSION = "2026-07-03-clear-accounts";
const ADMIN_ACCESS_PASSWORD = "978546";
const DEFAULT_EMPLOYEE_NAME = "Equipe";
const OWNER_ADMIN_NAME = "Daniel Freire Tavares";

const ROLE_LABELS = {
  admin: "Administrador geral",
  employee: "Equipe",
};

const ROLE_VIEWS = {
  admin: ["painel", "produtos", "retiradas", "entradas", "estoque-consultorio", "entrada-estoque-casa", "estoque-casa", "historico-retiradas", "minha-senha", "acessos"],
  employee: ["painel", "produtos", "retiradas", "estoque-consultorio", "historico-retiradas", "minha-senha"],
};

const FIXED_PRODUCTS = [
  { id: "produto-001", name: "belotero intense", unit: "seringa", min: 1, initial: 0, homeStock: 0 },
  { id: "produto-002", name: "belotero balance", unit: "seringa", min: 1, initial: 0, homeStock: 0 },
  { id: "produto-003", name: "Belotero volume", unit: "seringa", min: 1, initial: 0, homeStock: 0 },
  { id: "produto-004", name: "seringas Biogelis volume", unit: "seringa", min: 1, initial: 0, homeStock: 0 },
  { id: "produto-005", name: "restylane gel", unit: "seringa", min: 1, initial: 0, homeStock: 0 },
  { id: "produto-006", name: "seringa belotero volume", unit: "seringa", min: 1, initial: 0, homeStock: 0 },
  { id: "produto-007", name: "toxinas", unit: "frasco", min: 1, initial: 0, homeStock: 0 },
  { id: "produto-008", name: "radiesse", unit: "seringa", min: 1, initial: 0, homeStock: 0 },
  { id: "produto-009", name: "restylane lyft", unit: "seringa", min: 1, initial: 0, homeStock: 0 },
  { id: "produto-010", name: "Canula 22Gx50mm", unit: "unidade", min: 1, initial: 0, homeStock: 0 },
  { id: "produto-011", name: "Bd 30U", unit: "unidade", min: 1, initial: 0, homeStock: 0 },
];

const seedData = {
  products: structuredClone(FIXED_PRODUCTS),
  movements: [],
  homeEntryReviews: [],
  logoutRequests: [],
  accessUsers: [],
  promotionReviews: [],
  accountsResetVersion: ACCOUNTS_RESET_VERSION,
  accessPassword: "8524",
};

const today = new Date().toISOString().slice(0, 10);
const todayDisplay = formatDate(today);
const HISTORY_PAGE_SIZE = 10;
const historyState = {
  withdraw: { page: 1, search: "" },
};
let serverSyncReady = false;
let serverSaveTimer = null;
let state = loadState();
let accessProfile = loadAccessProfile();

function loadAccessProfile() {
  const saved = localStorage.getItem(ACCESS_KEY);
  if (!saved) return null;
  try {
    const profile = JSON.parse(saved);
    if (!profile?.name || !ROLE_LABELS[profile.role]) return null;
    if (profile.name === "Funcionário") profile.name = DEFAULT_EMPLOYEE_NAME;
    return profile;
  } catch {
    localStorage.removeItem(ACCESS_KEY);
    return null;
  }
}

function loadState() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (parsed?.accountsResetVersion !== ACCOUNTS_RESET_VERSION) {
        localStorage.removeItem(ACCESS_KEY);
      }
      const sanitized = sanitizeState(parsed);
      saveState(sanitized);
      return sanitized;
    } catch {
      localStorage.removeItem(STORAGE_KEY);
    }
  }
  const data = sanitizeState(structuredClone(seedData));
  saveState(data);
  return data;
}

function saveState(next = state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  syncStateToServer(next);
}

function canUseServerStorage() {
  return location.protocol === "http:" || location.protocol === "https:";
}

function syncStateToServer(next = state) {
  if (!serverSyncReady || !canUseServerStorage()) return;
  clearTimeout(serverSaveTimer);
  serverSaveTimer = setTimeout(() => {
    fetch("/api/state", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(next),
    }).catch(() => {
      showToast("Não consegui salvar no servidor agora.");
    });
  }, 250);
}

async function loadSharedState() {
  if (!canUseServerStorage()) return;
  try {
    const response = await fetch("/api/state");
    if (!response.ok) throw new Error("Estado indisponível");
    const sharedState = await response.json();
    if (sharedState?.accountsResetVersion !== ACCOUNTS_RESET_VERSION) {
      localStorage.removeItem(ACCESS_KEY);
      accessProfile = null;
    }
    state = sanitizeState(sharedState);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    serverSyncReady = true;
    saveState();
    render();
    applyAccessProfile();
  } catch {
    serverSyncReady = true;
    showToast("Usando dados deste navegador até conectar ao servidor.");
  }
}

function sanitizeState(data) {
  const allowedIds = new Set(FIXED_PRODUCTS.map((product) => product.id));
  const savedProducts = Array.isArray(data?.products) ? data.products : [];
  const cleanupExtraAdminsDeleted = Boolean(data?.cleanupExtraAdminsDeleted);
  const shouldResetAccounts = data?.accountsResetVersion !== ACCOUNTS_RESET_VERSION;
  const accessUsers = Array.isArray(data?.accessUsers)
    ? data.accessUsers
      .filter((user) => user?.name && ROLE_LABELS[user.role])
      .filter((user) => isFullName(user.name))
      .filter((user) => cleanupExtraAdminsDeleted || user.role !== "admin" || normalizeName(user.name) === "daniel")
      .map((user) => ({
        ...user,
        name: user.name === "Funcionário" ? DEFAULT_EMPLOYEE_NAME : user.name,
        password: user.password ? String(user.password) : "",
      }))
    : [];
  return {
    products: FIXED_PRODUCTS.map((product) => {
      const saved = savedProducts.find((item) => item.id === product.id);
      return { ...product, homeStock: Number(saved?.homeStock || 0) };
    }),
    movements: Array.isArray(data?.movements)
      ? data.movements.filter((movement) => allowedIds.has(movement.productId))
      : [],
    homeEntryReviews: Array.isArray(data?.homeEntryReviews)
      ? data.homeEntryReviews.filter((entry) => allowedIds.has(entry.productId))
      : [],
    logoutRequests: shouldResetAccounts || !Array.isArray(data?.logoutRequests) ? [] : data.logoutRequests,
    accessUsers: shouldResetAccounts ? [] : accessUsers,
    promotionReviews: shouldResetAccounts || !Array.isArray(data?.promotionReviews)
      ? []
      : data.promotionReviews.filter((item) => item?.name && isFullName(item.name)),
    cleanupExtraAdminsDeleted: true,
    accountsResetVersion: ACCOUNTS_RESET_VERSION,
    accessPassword: String(!data?.accessPassword || data.accessPassword === "85-24" ? "8524" : data.accessPassword),
  };
}

function $(selector) {
  return document.querySelector(selector);
}

function $all(selector) {
  return Array.from(document.querySelectorAll(selector));
}

function productById(id) {
  return state.products.find((product) => product.id === id);
}

function normalizeName(name) {
  return String(name || "").trim().toLowerCase();
}

function accessUserByName(name) {
  const normalized = normalizeName(name);
  return state.accessUsers.find((user) => normalizeName(user.name) === normalized);
}

function isFullName(name) {
  return String(name || "").trim().split(/\s+/).length >= 2;
}

function isOwnerAdmin() {
  return accessProfile?.role === "admin" && normalizeName(accessProfile.name) === normalizeName(OWNER_ADMIN_NAME);
}

function accessUserByPassword(password) {
  return state.accessUsers.find((user) => user.password && user.password === password);
}

function currentAccessUser() {
  if (!accessProfile) return null;
  return accessUserByName(accessProfile.name);
}

function userCurrentPassword(user) {
  if (user?.password) return user.password;
  return user?.role === "admin" ? ADMIN_ACCESS_PASSWORD : state.accessPassword;
}

function registerAccessUser(name, role = "employee") {
  const cleanName = String(name || "").trim();
  let user = accessUserByName(cleanName);
  if (!user) {
    user = {
      id: crypto.randomUUID(),
      name: cleanName,
      role,
      password: "",
      createdAt: new Date().toLocaleString("pt-BR"),
    };
    state.accessUsers.push(user);
    saveState();
    return user;
  }
  if (user.role !== role) user.role = role;
  return user;
}

function formatQty(value) {
  return Number(value || 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}

function parseQty(value) {
  return Number(String(value || "").replace(",", "."));
}

function formatDate(date) {
  if (!date) return "";
  if (String(date).includes("/")) return date;
  return new Date(`${date}T00:00:00`).toLocaleDateString("pt-BR");
}

function formatDateInput(value) {
  let numbers = value.replace(/\D/g, "");

  if (numbers.length > 8) {
    numbers = numbers.slice(0, 8);
  }

  if (numbers.length <= 2) {
    return numbers;
  }

  if (numbers.length <= 4) {
    return numbers.slice(0, 2) + "/" + numbers.slice(2);
  }

  let day = numbers.slice(0, 2);
  let month = numbers.slice(2, 4);
  let year = numbers.slice(4);

  if (year.length === 2) {
    year = "20" + year;
  }

  return day + "/" + month + "/" + year;
}

function validateDate(date) {
  const [day, month, year] = date.split("/").map(Number);

  if (!day || !month || !year) return false;
  if (year < 2000) return false;
  if (month < 1 || month > 12) return false;

  const testDate = new Date(year, month - 1, day);

  return (
    testDate.getFullYear() === year &&
    testDate.getMonth() === month - 1 &&
    testDate.getDate() === day
  );
}

function dateToSortValue(date) {
  if (!date) return 0;
  if (String(date).includes("/")) {
    const [day, month, year] = date.split("/").map(Number);
    return new Date(year, month - 1, day).getTime();
  }
  return new Date(`${date}T00:00:00`).getTime();
}

function stockFor(productId) {
  const product = productById(productId);
  const initial = Number(product?.initial || 0);
  return state.movements.reduce((sum, movement) => {
    if (movement.productId !== productId) return sum;
    return movement.type === "entry" ? sum + Number(movement.qty) : sum - Number(movement.qty);
  }, initial);
}

function sortedProducts() {
  return [...state.products].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

function sortedMovements() {
  return [...state.movements].sort((a, b) => {
    const dateDiff = dateToSortValue(b.date) - dateToSortValue(a.date);
    return dateDiff || String(b.id).localeCompare(String(a.id));
  });
}

function setTodayFields() {
  $("#todayLabel").textContent = new Date().toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
  $("#withdrawDate").value = todayDisplay;
  $("#entryDate").value = todayDisplay;
  $("#homeEntryDate").value = todayDisplay;
}

function render() {
  renderProductSelects();
  renderPanel();
  renderProductsTable();
  renderClinicStockTable();
  renderHomeStockTable();
  renderHomeEntryReviews();
  renderLogoutRequests();
  renderAccessUsers();
  renderMovementTables();
}

function signInUser(user) {
  accessProfile = {
    name: user.name,
    role: user.role,
  };
  localStorage.setItem(ACCESS_KEY, JSON.stringify(accessProfile));
  applyAccessProfile();
}

function findAccessUser(name, password = "") {
  if (!name || !isFullName(name)) return null;
  const savedUser = accessUserByName(name);
  if (!password && savedUser) return savedUser;
  if (password === ADMIN_ACCESS_PASSWORD) return registerAccessUser(name, "admin");
  if (savedUser?.password === password) return savedUser;
  if (password === state.accessPassword) return registerAccessUser(name, "employee");
  return null;
}

function tryAutoAccess() {
  const name = $("#accessName").value.trim();
  if (!isFullName(name)) return;
  const user = accessUserByName(name);
  if (!user) return;
  signInUser(user);
}

function setupAccess() {
  $("#accessName").addEventListener("input", () => {
    clearTimeout(tryAutoAccess.timer);
    tryAutoAccess.timer = setTimeout(tryAutoAccess, 450);
  });
  $("#accessName").addEventListener("change", tryAutoAccess);

  $("#accessForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const name = $("#accessName").value.trim();
    const password = $("#accessPassword").value.trim();

    if (!name) {
      showToast("Digite o nome.");
      return;
    }
    if (!isFullName(name)) {
      showToast("Digite nome e sobrenome.");
      return;
    }

    const user = findAccessUser(name, password);
    if (!user) {
      showToast("Senha incorreta.");
      return;
    }

    signInUser(user);
  });

  $("#logoutBtn").addEventListener("click", () => {
    if (!accessProfile || accessProfile.role !== "admin") return;
    localStorage.removeItem(ACCESS_KEY);
    accessProfile = null;
    $("#accessForm").reset();
    applyAccessProfile();
  });

  $("#logoutRequestBtn").addEventListener("click", () => {
    if (!accessProfile || accessProfile.role !== "employee") return;
    localStorage.removeItem(ACCESS_KEY);
    accessProfile = null;
    $("#accessForm").reset();
    applyAccessProfile();
  });

  applyAccessProfile();
}

function applyAccessProfile() {
  if (!accessProfile) {
    $("#accessScreen").classList.remove("hidden");
    $("#appShell").classList.add("hidden");
    $("#accessPassword").value = "";
    return;
  }

  $("#accessScreen").classList.add("hidden");
  $("#appShell").classList.remove("hidden");
  let currentUser = accessUserByName(accessProfile.name);
  if (!currentUser) {
    currentUser = {
      id: crypto.randomUUID(),
      name: accessProfile.name,
      role: accessProfile.role,
      createdAt: new Date().toLocaleString("pt-BR"),
    };
    state.accessUsers.push(currentUser);
    saveState();
  } else if (currentUser.role !== accessProfile.role) {
    accessProfile.role = currentUser.role;
    localStorage.setItem(ACCESS_KEY, JSON.stringify(accessProfile));
  }
  $("#profilePill").textContent = `${accessProfile.name} - ${ROLE_LABELS[accessProfile.role]}`;

  const allowed = ROLE_VIEWS[accessProfile.role];
  $all(".nav-btn").forEach((button) => {
    button.classList.toggle("hidden", !allowed.includes(button.dataset.view));
  });
  $all(".admin-only").forEach((element) => {
    element.classList.toggle("hidden", accessProfile.role !== "admin");
  });
  $all(".employee-only").forEach((element) => {
    element.classList.toggle("hidden", accessProfile.role !== "employee");
  });
  renderLogoutRequests();
  renderAccessUsers();

  const current = document.querySelector(".nav-btn.active:not(.hidden)")?.dataset.view;
  switchView(current || allowed[0]);
}

function renderProductSelects() {
  const options = sortedProducts()
    .map((product) => `<option value="${product.id}">${escapeHtml(product.name)}</option>`)
    .join("");
  $("#withdrawProduct").innerHTML = options;
  $("#entryProduct").innerHTML = `<option value="">Selecione</option>${options}`;
  $("#homeEntryProduct").innerHTML = `<option value="">Selecione</option>${options}`;
}

function renderProductsTable() {
  const rows = sortedProducts()
    .map((product) => `
      <tr>
        <td>${escapeHtml(product.name)}</td>
        <td>${escapeHtml(product.unit)}</td>
        <td class="number">${formatQty(product.min)}</td>
      </tr>
    `)
    .join("");
  $("#productsTable").innerHTML = rows || emptyRow(3, "Nenhum produto cadastrado.");
}

function renderHomeStockTable() {
  const rows = sortedProducts()
    .map((product) => `
      <tr>
        <td>${escapeHtml(product.name)}</td>
        <td>${escapeHtml(product.unit)}</td>
        <td class="number">${formatQty(product.homeStock)}</td>
      </tr>
    `)
    .join("");
  $("#homeStockTable").innerHTML = rows || emptyRow(3, "Nenhum produto cadastrado.");
}

function renderHomeEntryReviews() {
  const list = $("#homeEntryReviewList");
  if (!list) return;
  const rows = [...(state.homeEntryReviews || [])].reverse().map((entry) => {
    const product = productById(entry.productId);
    return `
      <div class="entry-review" data-id="${escapeHtml(entry.id)}">
        <div>
          <strong>${escapeHtml(product?.name || "Produto")}</strong>
          <span>${escapeHtml(entry.date)} - ${formatQty(entry.qty)} ${escapeHtml(product?.unit || "")}</span>
        </div>
        <div class="entry-review-actions">
          <button class="ghost-btn" type="button" data-home-entry-keep="${escapeHtml(entry.id)}">Está certo</button>
          <button class="danger-btn" type="button" data-home-entry-delete="${escapeHtml(entry.id)}">Apagar</button>
        </div>
      </div>
    `;
  }).join("");
  list.innerHTML = rows;
}

function renderLogoutRequests() {
  const box = $("#logoutRequests");
  if (!box) return;
  if (!accessProfile || accessProfile.role !== "admin") {
    box.innerHTML = "";
    return;
  }
  const pending = state.logoutRequests.filter((request) => request.status === "pending");
  box.innerHTML = pending.map((request) => `
    <div class="logout-request">
      <div>
        <strong>Pedido para sair</strong>
        <span>${escapeHtml(request.name)} pediu para sair em ${escapeHtml(request.requestedAt)}.</span>
      </div>
      <div class="logout-request-actions">
        <button class="ghost-btn" type="button" data-logout-deny="${escapeHtml(request.id)}">Não autorizar</button>
        <button class="primary-btn compact-btn" type="button" data-logout-approve="${escapeHtml(request.id)}">Autorizar</button>
      </div>
    </div>
  `).join("");
}

function renderAccessUsers() {
  const list = $("#promotionReviewList");
  if (!list) return;
  const rows = [...(state.promotionReviews || [])].reverse()
    .map((item) => {
      const user = accessUserByName(item.name);
      const alreadyAdmin = user?.role === "admin";
      let action = `<button class="primary-btn compact-btn" type="button" data-promote-review="${escapeHtml(item.id)}">Promover para administrador geral</button>`;
      if (alreadyAdmin) {
        action = isOwnerAdmin() && normalizeName(user.name) !== normalizeName(OWNER_ADMIN_NAME)
          ? `<button class="danger-btn compact-btn" type="button" data-admin-remove="${escapeHtml(user.id)}">Remover administrador</button>`
          : `<span class="muted-action">Já é administrador</span>`;
      }
      return `
        <div class="entry-review" data-id="${escapeHtml(item.id)}">
          <div>
            <strong>${escapeHtml(item.name)}</strong>
            <span>${alreadyAdmin ? "Administrador geral" : "Equipe"}</span>
          </div>
          <div class="entry-review-actions">
            <button class="ghost-btn" type="button" data-promotion-keep="${escapeHtml(item.id)}">Deixar</button>
            ${action}
          </div>
        </div>
      `;
    })
    .join("");
  list.innerHTML = rows;
}

function renderClinicStockTable() {
  const rows = sortedProducts()
    .map((product) => `
      <tr>
        <td>${escapeHtml(product.name)}</td>
        <td>${escapeHtml(product.unit)}</td>
        <td class="number">${formatQty(stockFor(product.id))}</td>
      </tr>
    `)
    .join("");
  $("#clinicStockTable").innerHTML = rows || emptyRow(3, "Nenhum produto cadastrado.");
}

function renderPanel() {
  const alerts = sortedProducts().map((product) => {
    const clinicStock = stockFor(product.id);
    const homeStock = Number(product.homeStock || 0);
    const weeklyAverage = weeklyUseAverage(product.id);
    const weeklyNeed = Math.max(Number(product.min || 0), Math.ceil(weeklyAverage));

    if (clinicStock < weeklyNeed && homeStock <= 0) {
      return {
        level: "critical",
        title: `Comprar imediatamente ${product.name}`,
        detail: `Consultório: ${formatQty(clinicStock)} ${product.unit}. Casa: ${formatQty(homeStock)}. Média semanal: ${formatQty(weeklyAverage)}.`,
      };
    }

    if (clinicStock <= weeklyNeed && homeStock > 0) {
      const bringQty = Math.min(homeStock, Math.max(weeklyNeed - clinicStock, 1));
      return {
        level: "warning",
        title: `Trazer ${product.name}`,
        detail: `Trazer ${formatQty(bringQty)} ${product.unit} da casa para o consultório.`,
      };
    }

    if (clinicStock + homeStock <= weeklyNeed && weeklyAverage > 0) {
      return {
        level: "critical",
        title: `Encomendar ${product.name}`,
        detail: `O total casa + consultório pode não durar a próxima semana.`,
      };
    }

    return null;
  }).filter(Boolean);

  $("#panelAlerts").innerHTML = alerts.map((alert) => `
    <article class="panel-alert ${alert.level}">
      <strong>${escapeHtml(alert.title)}</strong>
      <span>${escapeHtml(alert.detail)}</span>
    </article>
  `).join("") || `<div class="empty-panel">Nenhum alerta no momento.</div>`;
}

function weeklyUseAverage(productId) {
  const now = new Date(`${today}T00:00:00`).getTime();
  const thirtyDays = 30 * 24 * 60 * 60 * 1000;
  const total = state.movements
    .filter((movement) => movement.type === "withdraw" && movement.productId === productId)
    .filter((movement) => now - dateToSortValue(movement.date) <= thirtyDays)
    .reduce((sum, movement) => sum + Number(movement.qty || 0), 0);
  return total / 4;
}

function renderMovementTables() {
  const withdrawals = filteredHistory("withdraw");

  const withdrawPage = paginate(withdrawals, historyState.withdraw.page);
  historyState.withdraw.page = withdrawPage.page;
  $("#withdrawTable").innerHTML = withdrawPage.items.map((movement) => {
    const product = productById(movement.productId);
    return `
      <tr>
        <td class="date">${formatDate(movement.date)}</td>
        <td>${escapeHtml(product?.name || "Produto removido")}</td>
        <td class="number">${formatQty(movement.qty)}</td>
        <td>${escapeHtml(movement.patient || "-")}</td>
      </tr>
    `;
  }).join("") || emptyRow(4, "Nenhuma retirada registrada.");
  updatePagination("withdraw", withdrawPage);
}

function filteredHistory(type) {
  const search = historyState.withdraw.search.trim().toLowerCase();
  return sortedMovements()
    .filter((movement) => movement.type === type)
    .filter((movement) => {
      if (!search) return true;
      const product = productById(movement.productId);
      const haystack = [
        formatDate(movement.date),
        product?.name || "",
        movement.qty,
        movement.patient || "",
      ].join(" ").toLowerCase();
      return haystack.includes(search);
    });
}

function paginate(items, requestedPage) {
  const totalPages = Math.max(1, Math.ceil(items.length / HISTORY_PAGE_SIZE));
  const page = Math.min(Math.max(1, requestedPage), totalPages);
  const start = (page - 1) * HISTORY_PAGE_SIZE;
  return {
    items: items.slice(start, start + HISTORY_PAGE_SIZE),
    page,
    totalPages,
    totalItems: items.length,
  };
}

function updatePagination(type, pageInfo) {
  $("#withdrawPageInfo").textContent = `Página ${pageInfo.page} de ${pageInfo.totalPages}`;
  $("#withdrawPrevBtn").disabled = pageInfo.page <= 1;
  $("#withdrawNextBtn").disabled = pageInfo.page >= pageInfo.totalPages;
}

function emptyRow(cols, message) {
  return `<tr><td class="empty-state" colspan="${cols}">${message}</td></tr>`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.remove("hidden");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.add("hidden"), 3200);
}

function playTopLoader() {
  const loader = $("#topLoader");
  if (!loader) return;
  loader.classList.remove("is-loading");
  loader.offsetHeight;
  loader.classList.add("is-loading");
  clearTimeout(playTopLoader.timer);
  playTopLoader.timer = setTimeout(() => {
    loader.classList.remove("is-loading");
  }, 4800);
}

function addMovement(movement) {
  state.movements.push({ id: crypto.randomUUID(), ...movement });
  saveState();
  render();
}

function download(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function csvValue(value) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

function switchView(view) {
  if (accessProfile && !ROLE_VIEWS[accessProfile.role].includes(view)) {
    view = ROLE_VIEWS[accessProfile.role][0];
  }
  playTopLoader();
  document.body.classList.remove("painel-view", "products-view", "estoque-consultorio-view", "entrada-estoque-casa-view", "estoque-casa-view", "retiradas-view", "historico-retiradas-view", "entradas-view", "minha-senha-view", "acessos-view");
  document.body.classList.add(`${view}-view`);
  $all(".nav-btn").forEach((btn) => btn.classList.toggle("active", btn.dataset.view === view));
  $all(".view").forEach((section) => section.classList.toggle("active", section.id === `view-${view}`));
}

function wireEvents() {
  $all(".nav-btn").forEach((button) => {
    button.addEventListener("click", () => switchView(button.dataset.view));
  });

  $("#withdrawHistorySearch").addEventListener("input", (event) => {
    historyState.withdraw.search = event.target.value;
    historyState.withdraw.page = 1;
    renderMovementTables();
  });
  $("#withdrawPrevBtn").addEventListener("click", () => {
    historyState.withdraw.page -= 1;
    renderMovementTables();
  });
  $("#withdrawNextBtn").addEventListener("click", () => {
    historyState.withdraw.page += 1;
    renderMovementTables();
  });

  $("#withdrawForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const productId = $("#withdrawProduct").value;
    const qty = parseQty($("#withdrawQty").value);
    const product = productById(productId);
    if (!product || qty <= 0) return;
    const available = stockFor(productId);
    if (qty > available) {
      showToast("Não é possível retirar quantidade maior que o estoque disponível.");
      return;
    }
    addMovement({
      type: "withdraw",
      date: todayDisplay,
      productId,
      qty,
      patient: $("#withdrawPatient").value.trim(),
    });
    event.target.reset();
    $("#withdrawDate").value = todayDisplay;
    showToast("Retirada registrada.");
  });

  $("#entryForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const productId = $("#entryProduct").value;
    const date = $("#entryDate").value.trim();
    const qty = parseQty($("#entryQty").value);
    if (!validateDate(date)) {
      showToast("Data inválida. Use DD/MM/AAAA.");
      return;
    }
    if (!qty || qty <= 0) {
      showToast("Quantidade inválida.");
      return;
    }
    if (!productById(productId)) return;
    const product = productById(productId);
    product.homeStock = Math.max(0, Number(product.homeStock || 0) - qty);
    addMovement({
      type: "entry",
      date,
      productId,
      qty,
    });
    event.target.reset();
    $("#entryDate").value = todayDisplay;
    showToast("Entrada registrada.");
  });

  $("#homeEntryForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const productId = $("#homeEntryProduct").value;
    const date = $("#homeEntryDate").value.trim();
    const qty = parseQty($("#homeEntryQty").value);
    const product = productById(productId);
    if (!validateDate(date)) {
      showToast("Data inválida. Use DD/MM/AAAA.");
      return;
    }
    if (!product || !qty || qty <= 0) {
      showToast("Quantidade inválida.");
      return;
    }
    product.homeStock = Number(product.homeStock || 0) + qty;
    state.homeEntryReviews.unshift({ id: crypto.randomUUID(), date, productId, qty });
    saveState();
    render();
    event.target.reset();
    $("#homeEntryDate").value = todayDisplay;
    showToast("Entrada no estoque casa registrada.");
  });


  $("#homeEntryReviewList").addEventListener("click", (event) => {
    const deleteId = event.target.dataset.homeEntryDelete;
    const keepId = event.target.dataset.homeEntryKeep;
    if (!deleteId && !keepId) return;
    const id = deleteId || keepId;
    const entry = state.homeEntryReviews.find((item) => item.id === id);
    if (!entry) return;
    if (deleteId) {
      const product = productById(entry.productId);
      if (product) {
        product.homeStock = Math.max(0, Number(product.homeStock || 0) - Number(entry.qty || 0));
      }
      showToast("Entrada apagada e estoque casa corrigido.");
    } else {
      showToast("Entrada confirmada.");
    }
    state.homeEntryReviews = state.homeEntryReviews.filter((item) => item.id !== id);
    saveState();
    render();
  });

  $("#logoutRequests").addEventListener("click", (event) => {
    const approveId = event.target.dataset.logoutApprove;
    const denyId = event.target.dataset.logoutDeny;
    if (!approveId && !denyId) return;
    const id = approveId || denyId;
    const request = state.logoutRequests.find((item) => item.id === id);
    if (!request) return;
    state.logoutRequests = state.logoutRequests.filter((item) => item.id !== id);
    if (approveId) {
      localStorage.removeItem(ACCESS_KEY);
      accessProfile = null;
      $("#accessForm").reset();
      showToast("Saída autorizada.");
      saveState();
      applyAccessProfile();
      renderLogoutRequests();
      return;
    }
    saveState();
    renderLogoutRequests();
    showToast("Pedido não autorizado.");
  });

  $("#promotionForm").addEventListener("submit", (event) => {
    event.preventDefault();
    if (!accessProfile || accessProfile.role !== "admin") return;
    const name = $("#promotionName").value.trim();
    if (!name) return;
    if (!isFullName(name)) {
      showToast("Digite nome e sobrenome.");
      return;
    }
    state.promotionReviews.unshift({ id: crypto.randomUUID(), name });
    saveState();
    renderAccessUsers();
    event.target.reset();
  });

  $("#promotionReviewList").addEventListener("click", (event) => {
    const promoteId = event.target.dataset.promoteReview;
    const keepId = event.target.dataset.promotionKeep;
    const removeAdminId = event.target.dataset.adminRemove;
    if ((!promoteId && !keepId && !removeAdminId) || !accessProfile || accessProfile.role !== "admin") return;
    if (removeAdminId) {
      if (!isOwnerAdmin()) {
        showToast("Só Daniel Freire Tavares pode remover administradores.");
        return;
      }
      const user = state.accessUsers.find((item) => item.id === removeAdminId);
      if (!user || user.role !== "admin") return;
      if (normalizeName(user.name) === normalizeName(OWNER_ADMIN_NAME)) {
        showToast("Daniel Freire Tavares não pode ser removido.");
        return;
      }
      user.role = "employee";
      saveState();
      renderAccessUsers();
      showToast(`${user.name} voltou para Equipe.`);
      return;
    }
    const id = promoteId || keepId;
    const review = state.promotionReviews.find((item) => item.id === id);
    if (!review) return;
    if (keepId) {
      state.promotionReviews = state.promotionReviews.filter((item) => item.id !== id);
      saveState();
      renderAccessUsers();
      showToast("Acesso mantido como está.");
      return;
    }
    let user = accessUserByName(review.name);
    if (!user) {
      user = {
        id: crypto.randomUUID(),
        name: review.name,
        role: "employee",
        createdAt: new Date().toLocaleString("pt-BR"),
      };
      state.accessUsers.push(user);
    }
    user.role = "admin";
    state.promotionReviews = state.promotionReviews.filter((item) => item.id !== id);
    saveState();
    renderAccessUsers();
    showToast(`${user.name} agora é administrador geral.`);
  });

  $("#userPasswordForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const user = currentAccessUser();
    if (!user) return;

    const currentPassword = $("#currentUserPassword").value.trim();
    const newPassword = $("#newUserPassword").value.trim();
    const confirmPassword = $("#confirmUserPassword").value.trim();

    if (currentPassword !== userCurrentPassword(user)) {
      showToast("Senha atual incorreta.");
      return;
    }
    if (!newPassword) {
      showToast("Digite a nova senha.");
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast("A confirmação da senha não confere.");
      return;
    }
    if (newPassword === ADMIN_ACCESS_PASSWORD || newPassword === state.accessPassword) {
      showToast("Escolha uma senha diferente da senha geral.");
      return;
    }
    const owner = accessUserByPassword(newPassword);
    if (owner && owner.id !== user.id) {
      showToast("Essa senha já está em uso.");
      return;
    }

    user.password = newPassword;
    saveState();
    event.target.reset();
    showToast("Senha atualizada.");
  });

  $("#exportJsonBtn").addEventListener("click", () => {
    download(`backup-estoque-${today}.json`, JSON.stringify(state, null, 2), "application/json");
  });

  $("#importJsonInput").addEventListener("change", async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      const imported = JSON.parse(await file.text());
      if (!Array.isArray(imported.products) || !Array.isArray(imported.movements)) {
        throw new Error("Formato inválido");
      }
      state = sanitizeState(imported);
      saveState();
      render();
      showToast("Backup importado. Produtos fora da lista fixa foram ignorados.");
    } catch {
      showToast("Não foi possível importar esse backup.");
    } finally {
      event.target.value = "";
    }
  });

}

document.body.classList.add("painel-view");
setTodayFields();
wireEvents();
render();
setupAccess();
loadSharedState();
playTopLoader();
window.addEventListener("pageshow", playTopLoader);
window.addEventListener("beforeunload", () => {
  const loader = $("#topLoader");
  if (loader) loader.classList.add("is-loading");
});
