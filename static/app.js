const statusEl = document.getElementById("server-status");
const formEl = document.getElementById("patient-form");
const listEl = document.getElementById("patients-list");
const gridEl = document.getElementById("schedule-grid");
const alertBox = document.getElementById("alert-box");
const optPanel = document.getElementById("optimizer-panel");
const optList = document.getElementById("optimizer-list");
const optSummary = document.getElementById("optimizer-summary");

const CLINIC_DAYS = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const STANDARD_HOURS = ["09:00", "10:00", "11:00", "14:00", "15:00", "16:00", "17:00", "18:00"];

let lastOptimization = [];

function showAlert(message) {
  alertBox.textContent = `⚠ ${message}`;
  alertBox.classList.remove("hidden");
  setTimeout(() => alertBox.classList.add("hidden"), 6000);
}

async function checkServer() {
  try {
    const res = await fetch("/api/health");
    if (res.ok) statusEl.textContent = "● SERVIDOR ONLINE // PULP + SQLITE";
  } catch {
    statusEl.textContent = "○ SERVIDOR OFFLINE";
  }
}

function formatBRL(value) {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function selectFreeSlot(day, hour) {
  document.getElementById("preferred_day").value = day;
  document.getElementById("preferred_time").value = hour;
  document.getElementById("form-section").scrollIntoView({ behavior: "smooth", block: "center" });
  document.getElementById("name").focus();
}

function renderScheduleGrid(patients) {
  const activePatients = patients.filter((p) => p.active);

  const allHours = Array.from(
    new Set([...STANDARD_HOURS, ...activePatients.map((p) => p.preferred_time)])
  ).sort();

  let html = `<div class="grid-header">HORA</div>`;
  for (const day of CLINIC_DAYS) {
    html += `<div class="grid-header">${day}</div>`;
  }

  for (const hour of allHours) {
    html += `<div class="grid-time">${hour}</div>`;

    for (const day of CLINIC_DAYS) {
      const matches = activePatients.filter(
        (p) => p.preferred_day === day && p.preferred_time === hour
      );

      if (matches.length === 0) {
        html += `
          <div class="slot-cell slot-free" onclick="selectFreeSlot('${day}', '${hour}')" title="Agendar ${day} às ${hour}">
            + Livre
          </div>
        `;
      } else {
        const totalLoad = matches.reduce(
          (sum, p) => sum + (p.frequency === "Semanal" ? 1.0 : 0.5),
          0
        );
        const isHalfFree = totalLoad < 1.0;

        const patientsMarkup = matches
          .map(
            (p) => `
            <div>
              <div class="slot-patient-name" title="${p.name}">${p.name}</div>
              <div class="slot-sub">
                <span>${p.modality}</span>
                <span>${p.frequency === "Semanal" ? "Sem" : "Quinz"}</span>
              </div>
            </div>
          `
          )
          .join("");

        const halfSlotButton = isHalfFree
          ? `<button type="button" class="slot-add-half" onclick="selectFreeSlot('${day}', '${hour}')">+ vaga quinzenal</button>`
          : "";

        html += `
          <div class="slot-cell slot-occupied ${isHalfFree ? "biweekly" : ""}">
            ${patientsMarkup}
            ${halfSlotButton}
          </div>
        `;
      }
    }
  }

  gridEl.innerHTML = html;
  return allHours.length * CLINIC_DAYS.length;
}

function updateMetrics(patients, totalSlots) {
  const activePatients = patients.filter((p) => p.active);
  const socialCount = activePatients.filter((p) => p.is_social_tier).length;

  const monthlyRevenue = activePatients.reduce((total, p) => {
    const multiplier = p.frequency === "Semanal" ? 4 : 2;
    return total + p.session_fee * multiplier;
  }, 0);

  const weeklyLoadUsed = activePatients.reduce(
    (sum, p) => sum + (p.frequency === "Semanal" ? 1.0 : 0.5),
    0
  );

  document.getElementById("metric-active").textContent = activePatients.length;
  document.getElementById("metric-revenue").textContent = formatBRL(monthlyRevenue);
  document.getElementById("metric-social").textContent = `${socialCount} / ${activePatients.length}`;
  document.getElementById("metric-occupancy").textContent = `${weeklyLoadUsed} / ${totalSlots}`;
  document.getElementById("total-count").textContent = `${patients.length} registro(s)`;
}

async function loadPatients() {
  const res = await fetch("/api/patients/");
  const patients = await res.json();

  const totalSlots = renderScheduleGrid(patients);
  updateMetrics(patients, totalSlots);

  if (patients.length === 0) {
    listEl.innerHTML = `<div class="empty-state">Nenhum horário cadastrado ainda. Clique em um slot <strong>+ Livre</strong> acima ou preencha o formulário ao lado.</div>`;
    return;
  }

  listEl.innerHTML = patients
    .map(
      (p) => `
      <div class="patient-item ${p.active ? "" : "paused"}">
        <div>
          <div class="patient-title">
            <span>${p.name}</span>
            <span class="tag">${p.modality}</span>
            ${p.is_social_tier ? `<span class="tag social">SOCIAL</span>` : ""}
          </div>
          <div class="patient-meta">
            ${p.preferred_day} às ${p.preferred_time} • ${p.frequency} • <strong>${formatBRL(p.session_fee)}</strong>/sessão
          </div>
        </div>
        <div class="actions">
          <button class="btn-small" onclick="editFee(${p.id}, ${p.session_fee})">Editar R$</button>
          <button class="btn-small" onclick="toggleActive(${p.id}, ${!p.active})">${p.active ? "Pausar" : "Reativar"}</button>
          <button class="btn-small" onclick="removePatient(${p.id})">Excluir</button>
        </div>
      </div>
    `
    )
    .join("");
}

formEl.addEventListener("submit", async (e) => {
  e.preventDefault();
  alertBox.classList.add("hidden");

  const payload = {
    name: document.getElementById("name").value.trim(),
    modality: document.getElementById("modality").value,
    frequency: document.getElementById("frequency").value,
    preferred_day: document.getElementById("preferred_day").value,
    preferred_time: document.getElementById("preferred_time").value,
    session_fee: parseFloat(document.getElementById("session_fee").value),
    is_social_tier: document.getElementById("is_social_tier").checked,
  };

  const res = await fetch("/api/patients/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const err = await res.json();
    showAlert(err.detail || "Não foi possível salvar o atendimento.");
    return;
  }

  formEl.reset();
  document.getElementById("preferred_time").value = "14:00";
  document.getElementById("session_fee").value = "150.00";
  await loadPatients();
});

async function editFee(id, currentFee) {
  const input = prompt("Novo valor da sessão (R$):", currentFee);
  if (input === null) return;
  const newFee = parseFloat(input.replace(",", "."));
  if (Number.isNaN(newFee) || newFee < 0) return;

  await fetch(`/api/patients/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ session_fee: newFee }),
  });
  await loadPatients();
}

async function toggleActive(id, nextState) {
  const res = await fetch(`/api/patients/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ active: nextState }),
  });

  if (!res.ok) {
    const err = await res.json();
    showAlert(err.detail || "Conflito ao reativar paciente.");
    return;
  }
  await loadPatients();
}

async function removePatient(id) {
  await fetch(`/api/patients/${id}`, { method: "DELETE" });
  await loadPatients();
}

document.getElementById("btn-optimize").addEventListener("click", async () => {
  const res = await fetch("/api/schedule/optimize", { method: "POST" });
  const data = await res.json();
  lastOptimization = data.assignments || [];

  optSummary.textContent = `Status: ${data.status} • ${data.moved_count} ajuste(s) sugerido(s) para eliminar colisões e janelas.`;
  optList.innerHTML = lastOptimization
    .map(
      (item) => `
      <div class="patient-item">
        <div>
          <div class="patient-title">
            <span>${item.name}</span>
            <span class="tag">${item.frequency}</span>
            ${item.changed ? `<span class="tag social">REALOCADO</span>` : `<span class="tag">MANTIDO</span>`}
          </div>
          <div class="patient-meta">
            ${item.changed ? `${item.old_day} ${item.old_time} → <strong>${item.new_day} às ${item.new_time}</strong>` : `${item.new_day} às ${item.new_time}`}
          </div>
        </div>
      </div>
    `
    )
    .join("");

  optPanel.classList.remove("hidden");
});

document.getElementById("btn-apply-opt").addEventListener("click", async () => {
  await fetch("/api/schedule/apply", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(lastOptimization),
  });
  optPanel.classList.add("hidden");
  await loadPatients();
});

document.getElementById("btn-close-opt").addEventListener("click", () => {
  optPanel.classList.add("hidden");
});

checkServer();
loadPatients();