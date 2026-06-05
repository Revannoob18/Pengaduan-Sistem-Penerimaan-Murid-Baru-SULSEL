const APP_DATA = {
    complaints: [],
    currentAdminId: null,
    isAdminMode: false
};

const STORAGE_KEY = "spmbComplaintsV2";
const ADMIN_PASSWORD = "admin123";

const FAQ_DATA = [
    {
        question: "Apa itu layanan pengaduan SPMB Sulawesi Selatan?",
        answer: "Layanan ini digunakan calon murid, orang tua, dan wali untuk melaporkan kendala selama proses Sistem Penerimaan Murid Baru (SPMB) pada jenjang SMA, SMK, dan SLB."
    },
    {
        question: "Bagaimana cara mengirim pengaduan?",
        answer: "Buka menu Buat Pengaduan, isi data wajib dengan lengkap, lalu kirim. Sistem akan memberikan nomor tiket otomatis."
    },
    {
        question: "Bagaimana melacak status pengaduan?",
        answer: "Masukkan nomor tiket atau NISN di menu Lacak Pengaduan. Status terakhir dan riwayat proses akan ditampilkan."
    },
    {
        question: "Apakah bisa mengirim secara anonim?",
        answer: "Bisa. Aktifkan opsi anonim ketika mengisi formulir. Identitas pelapor tidak ditampilkan pada ringkasan admin."
    },
    {
        question: "Berapa estimasi respons?",
        answer: "Estimasi umum: Sangat Tinggi 1-2 hari kerja, Tinggi 2-3 hari, Sedang 3-5 hari, Rendah 5-7 hari kerja."
    }
];

function query(id) {
    return document.getElementById(id);
}

function formatDate(value) {
    return new Date(value).toLocaleDateString("id-ID", {
        year: "numeric",
        month: "long",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

function generateTicketNumber() {
    const date = new Date();
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    const serial = Math.floor(Math.random() * 100000).toString().padStart(5, "0");
    return `SPMB-${y}${m}${d}-${serial}`;
}

function saveData() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(APP_DATA.complaints));
    updateDashboard();
}

function loadData() {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
        APP_DATA.complaints = [];
        return;
    }

    try {
        APP_DATA.complaints = JSON.parse(raw);
    } catch (_error) {
        APP_DATA.complaints = [];
    }
}

function getStatusBadge(status) {
    const classes = {
        Baru: "badge-new",
        Diproses: "badge-processing",
        Selesai: "badge-resolved",
        Ditolak: "badge-rejected"
    };
    return `<span class="badge ${classes[status] || "badge-new"}">${status}</span>`;
}

function getUrgencyBadge(urgency) {
    const classes = {
        Rendah: "badge-new",
        Sedang: "badge-processing",
        Tinggi: "badge-warning",
        "Sangat Tinggi": "badge-rejected"
    };
    return `<span class="badge ${classes[urgency] || "badge-new"}">${urgency}</span>`;
}

function switchTab(tabName) {
    document.querySelectorAll(".tab-content").forEach((el) => {
        el.classList.remove("active");
    });

    document.querySelectorAll(".nav-tab").forEach((el) => {
        el.classList.remove("active");
    });

    query(tabName).classList.add("active");
    const activeButton = document.querySelector(`[data-tab="${tabName}"]`);
    if (activeButton) {
        activeButton.classList.add("active");
    }

    if (tabName === "dashboard") {
        updateDashboard();
    }

    if (tabName === "admin") {
        query("adminDashboard").style.display = APP_DATA.isAdminMode ? "block" : "none";
        if (APP_DATA.isAdminMode) {
            filterAdminComplaints();
        }
    }

    if (tabName === "help") {
        renderFAQ();
    }
}

function showToast(message, type = "info") {
    const wrap = query("toastWrap");
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.innerHTML = `<span>${message}</span><button class="close-btn" aria-label="Tutup notifikasi">x</button>`;

    const close = toast.querySelector("button");
    close.addEventListener("click", () => {
        toast.remove();
    });

    wrap.appendChild(toast);
    setTimeout(() => {
        toast.remove();
    }, 4500);
}

function resetComplaintForm() {
    query("complaintForm").reset();
    query("fileAttachmentSection").hidden = true;
}

function updateDashboard() {
    const all = APP_DATA.complaints.length;
    const pending = APP_DATA.complaints.filter((c) => c.status === "Baru").length;
    const processing = APP_DATA.complaints.filter((c) => c.status === "Diproses").length;
    const done = APP_DATA.complaints.filter((c) => c.status === "Selesai" || c.status === "Ditolak").length;

    query("statTotal").textContent = all;
    query("statPending").textContent = pending;
    query("statProcessing").textContent = processing;
    query("statDone").textContent = done;

    const list = query("latestComplaints");
    const latest = APP_DATA.complaints.slice(-5).reverse();

    if (latest.length === 0) {
        list.innerHTML = '<div class="empty">Belum ada pengaduan masuk.</div>';
        return;
    }

    let html = '<div class="ticket-list">';
    latest.forEach((item) => {
        html += `
            <article class="ticket" data-ticket="${item.ticketNumber}">
                <div class="ticket-head">
                    <div class="ticket-id">${item.ticketNumber}</div>
                    <div>${getStatusBadge(item.status)}</div>
                </div>
                <p><strong>Pelapor:</strong> ${item.isAnonymous ? "Anonim" : item.name}</p>
                <p><strong>Kategori:</strong> ${item.category} | <strong>Tanggal:</strong> ${new Date(item.createdAt).toLocaleDateString("id-ID")}</p>
            </article>`;
    });
    html += "</div>";
    list.innerHTML = html;

    list.querySelectorAll(".ticket").forEach((card) => {
        card.addEventListener("click", () => {
            viewComplaintDetail(card.dataset.ticket);
        });
    });
}

function validateComplaint(data) {
    const required = [
        "name", "email", "phone", "nisn", "ppdbPath", "district",
        "targetSchool", "category", "urgency", "description"
    ];

    for (const key of required) {
        if (!data[key]) {
            return "Semua field wajib diisi.";
        }
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
        return "Format email tidak valid.";
    }

    if (!/^\d{10,15}$/.test(data.phone.replace(/\s+/g, ""))) {
        return "Nomor telepon harus 10 sampai 15 digit.";
    }

    if (!/^\d{10}$/.test(data.nisn)) {
        return "NISN harus tepat 10 digit angka.";
    }

    return null;
}

function submitComplaint() {
    const payload = {
        name: query("complaintName").value.trim(),
        email: query("complaintEmail").value.trim(),
        phone: query("complaintPhone").value.trim(),
        nisn: query("complaintNISN").value.trim(),
        ppdbPath: query("complaintPPDBPath").value,
        district: query("complaintDistrict").value,
        targetSchool: query("complaintTargetSchool").value.trim(),
        category: query("complaintCategory").value,
        urgency: query("complaintUrgency").value,
        description: query("complaintDescription").value.trim(),
        isAnonymous: query("complaintAnonymous").checked
    };

    const error = validateComplaint(payload);
    if (error) {
        showToast(error, "error");
        return;
    }

    const complaint = {
        ...payload,
        ticketNumber: generateTicketNumber(),
        status: "Baru",
        response: "",
        timeline: [
            {
                date: new Date().toISOString(),
                status: "Baru",
                note: "Pengaduan diterima oleh sistem"
            }
        ],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
    };

    APP_DATA.complaints.push(complaint);
    saveData();
    resetComplaintForm();
    showToast(`Pengaduan berhasil dikirim. Nomor tiket: ${complaint.ticketNumber}`, "success");
    switchTab("dashboard");
}

function displayTrackingResult(complaint) {
    const container = query("trackingResult");
    let html = `
        <section class="panel">
            <div class="panel-head">
                <h2>Status Pengaduan</h2>
                ${getStatusBadge(complaint.status)}
            </div>
            <div class="panel-body">
                <div class="detail-row"><strong>Nomor Tiket</strong><span>${complaint.ticketNumber}</span></div>
                <div class="detail-row"><strong>Pelapor</strong><span>${complaint.isAnonymous ? "Anonim" : complaint.name}</span></div>
                <div class="detail-row"><strong>NISN</strong><span>${complaint.nisn}</span></div>
                <div class="detail-row"><strong>Kategori</strong><span>${complaint.category}</span></div>
                <div class="detail-row"><strong>Urgensi</strong><span>${getUrgencyBadge(complaint.urgency)}</span></div>
                <div class="detail-row"><strong>Tanggal</strong><span>${formatDate(complaint.createdAt)}</span></div>
                <div class="detail-row"><strong>Deskripsi</strong><span>${complaint.description}</span></div>
                ${complaint.response ? `<div class="detail-row"><strong>Tanggapan Admin</strong><span>${complaint.response}</span></div>` : ""}
            </div>
        </section>
        <section class="panel">
            <div class="panel-head"><h2>Riwayat Tindak Lanjut</h2></div>
            <div class="panel-body"><div class="timeline">`;

    complaint.timeline.forEach((item) => {
        html += `<div class="timeline-item"><div class="timeline-date">${formatDate(item.date)}</div><div><strong>${item.status}</strong> - ${item.note}</div></div>`;
    });

    html += "</div></div></section>";
    container.innerHTML = html;
}

function searchTracking() {
    const ticket = query("trackingTicketNumber").value.trim();
    const nisn = query("trackingNISN").value.trim();

    if (!ticket && !nisn) {
        showToast("Masukkan nomor tiket atau NISN.", "error");
        return;
    }

    let result = null;
    if (ticket) {
        result = APP_DATA.complaints.find((item) => item.ticketNumber === ticket);
    }

    if (!result && nisn) {
        result = APP_DATA.complaints.find((item) => item.nisn === nisn);
    }

    if (!result) {
        query("trackingResult").innerHTML = '<div class="error-box">Data tidak ditemukan. Pastikan nomor tiket atau NISN benar.</div>';
        return;
    }

    displayTrackingResult(result);
}

function loginAdmin() {
    const password = query("adminPassword").value;
    if (password !== ADMIN_PASSWORD) {
        showToast("Password admin tidak sesuai.", "error");
        return;
    }

    APP_DATA.isAdminMode = true;
    query("adminPassword").value = "";
    query("adminDashboard").style.display = "block";
    query("metaRole").textContent = "Admin Desk";
    query("roleBadge").textContent = "Admin";
    query("roleBadge").classList.add("admin");
    filterAdminComplaints();
    showToast("Mode admin aktif.", "success");
}

function logoutAdmin() {
    APP_DATA.isAdminMode = false;
    query("adminDashboard").style.display = "none";
    query("metaRole").textContent = "Pengunjung";
    query("roleBadge").textContent = "Pelapor";
    query("roleBadge").classList.remove("admin");
    showToast("Mode admin dinonaktifkan.", "warning");
}

function resetAdminFilters() {
    query("adminFilterStatus").value = "";
    query("adminFilterDistrict").value = "";
    query("adminFilterCategory").value = "";
    filterAdminComplaints();
}

function filterAdminComplaints() {
    const status = query("adminFilterStatus").value;
    const district = query("adminFilterDistrict").value;
    const category = query("adminFilterCategory").value;

    let rows = APP_DATA.complaints;
    if (status) {
        rows = rows.filter((item) => item.status === status);
    }
    if (district) {
        rows = rows.filter((item) => item.district === district);
    }
    if (category) {
        rows = rows.filter((item) => item.category === category);
    }

    const body = query("adminComplaintsTableBody");
    if (!rows.length) {
        body.innerHTML = '<tr><td colspan="7"><div class="empty">Tidak ada data untuk filter saat ini.</div></td></tr>';
        return;
    }

    let html = "";
    rows.forEach((item) => {
        html += `
            <tr>
                <td>${item.ticketNumber}</td>
                <td>${item.isAnonymous ? "Anonim" : item.name}</td>
                <td>${item.category}</td>
                <td>${getStatusBadge(item.status)}</td>
                <td>${getUrgencyBadge(item.urgency)}</td>
                <td>${new Date(item.createdAt).toLocaleDateString("id-ID")}</td>
                <td><button class="btn btn-soft" data-edit-ticket="${item.ticketNumber}">Edit</button></td>
            </tr>`;
    });

    body.innerHTML = html;
    body.querySelectorAll("[data-edit-ticket]").forEach((btn) => {
        btn.addEventListener("click", () => {
            openEditStatusModal(btn.dataset.editTicket);
        });
    });
}

function openModal(modalId) {
    query(modalId).classList.add("show");
}

function closeModal(modalId) {
    query(modalId).classList.remove("show");
}

function viewComplaintDetail(ticketNumber) {
    const complaint = APP_DATA.complaints.find((item) => item.ticketNumber === ticketNumber);
    if (!complaint) {
        return;
    }

    let html = `
        <div class="detail-row"><strong>Nomor Tiket</strong><span>${complaint.ticketNumber}</span></div>
        <div class="detail-row"><strong>Status</strong><span>${getStatusBadge(complaint.status)}</span></div>
        <div class="detail-row"><strong>Nama Pelapor</strong><span>${complaint.isAnonymous ? "Anonim" : complaint.name}</span></div>
        <div class="detail-row"><strong>Email</strong><span>${complaint.isAnonymous ? "-" : complaint.email}</span></div>
        <div class="detail-row"><strong>Nomor Telepon</strong><span>${complaint.isAnonymous ? "-" : complaint.phone}</span></div>
        <div class="detail-row"><strong>NISN</strong><span>${complaint.nisn}</span></div>
        <div class="detail-row"><strong>Jalur SPMB</strong><span>${complaint.ppdbPath}</span></div>
        <div class="detail-row"><strong>Kabupaten/Kota</strong><span>${complaint.district}</span></div>
        <div class="detail-row"><strong>Sekolah Tujuan</strong><span>${complaint.targetSchool}</span></div>
        <div class="detail-row"><strong>Kategori</strong><span>${complaint.category}</span></div>
        <div class="detail-row"><strong>Urgensi</strong><span>${getUrgencyBadge(complaint.urgency)}</span></div>
        <div class="detail-row"><strong>Deskripsi</strong><span>${complaint.description}</span></div>
        <div class="detail-row"><strong>Tanggal</strong><span>${formatDate(complaint.createdAt)}</span></div>`;

    if (complaint.response) {
        html += `<div class="detail-row"><strong>Tanggapan Admin</strong><span>${complaint.response}</span></div>`;
    }

    query("complaintModalBody").innerHTML = html;
    openModal("complaintModal");
}

function openEditStatusModal(ticketNumber) {
    APP_DATA.currentAdminId = ticketNumber;
    const complaint = APP_DATA.complaints.find((item) => item.ticketNumber === ticketNumber);
    if (!complaint) {
        return;
    }

    query("editStatusValue").value = complaint.status;
    query("editStatusResponse").value = complaint.response || "";
    openModal("editStatusModal");
}

function saveStatusUpdate() {
    const ticketNumber = APP_DATA.currentAdminId;
    const complaint = APP_DATA.complaints.find((item) => item.ticketNumber === ticketNumber);
    if (!complaint) {
        return;
    }

    const newStatus = query("editStatusValue").value;
    const response = query("editStatusResponse").value.trim();

    complaint.status = newStatus;
    complaint.response = response;
    complaint.updatedAt = new Date().toISOString();
    complaint.timeline.push({
        date: complaint.updatedAt,
        status: newStatus,
        note: response || `Status diperbarui menjadi ${newStatus}`
    });

    saveData();
    filterAdminComplaints();
    closeModal("editStatusModal");
    showToast("Status pengaduan berhasil diperbarui.", "success");
}

function renderFAQ() {
    const container = query("faqContainer");
    let html = "";

    FAQ_DATA.forEach((item, index) => {
        html += `
            <article class="help-item" data-help="${index}">
                <button type="button" class="help-q">${item.question}</button>
                <div class="help-a">${item.answer}</div>
            </article>`;
    });

    container.innerHTML = html;
    container.querySelectorAll(".help-q").forEach((btn) => {
        btn.addEventListener("click", () => {
            btn.parentElement.classList.toggle("open");
        });
    });
}

function attachEvents() {
    document.querySelectorAll(".nav-tab").forEach((button) => {
        button.addEventListener("click", () => {
            switchTab(button.dataset.tab);
        });
    });

    query("sendComplaintBtn").addEventListener("click", submitComplaint);
    query("resetComplaintBtn").addEventListener("click", resetComplaintForm);
    query("searchTrackingBtn").addEventListener("click", searchTracking);
    query("loginAdminBtn").addEventListener("click", loginAdmin);
    query("logoutAdminBtn").addEventListener("click", logoutAdmin);
    query("resetFilterBtn").addEventListener("click", resetAdminFilters);
    query("saveStatusBtn").addEventListener("click", saveStatusUpdate);

    query("adminFilterStatus").addEventListener("change", filterAdminComplaints);
    query("adminFilterDistrict").addEventListener("change", filterAdminComplaints);
    query("adminFilterCategory").addEventListener("change", filterAdminComplaints);

    query("complaintAttachFile").addEventListener("change", (event) => {
        query("fileAttachmentSection").hidden = !event.target.checked;
    });

    document.querySelectorAll("[data-close-modal]").forEach((button) => {
        button.addEventListener("click", () => {
            closeModal(button.dataset.closeModal);
        });
    });

    window.addEventListener("click", (event) => {
        if (event.target.classList.contains("modal")) {
            event.target.classList.remove("show");
        }
    });
}

function boot() {
    loadData();
    attachEvents();
    updateDashboard();
    renderFAQ();
}

document.addEventListener("DOMContentLoaded", boot);
