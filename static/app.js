const statusEl = document.getElementById("server-status");
const formEl = document.getElementById("patient-form");
const listEl = document.getElementById("patients-list");

async function checkServer() {
  try {
    const res = await fetch("/api/health");
    if (res.ok) {
      statusEl.textContent = "● SERVIDOR ONLINE // SQLITE ATIVO";
    }
  } catch {
    statusEl.textContent = "○ SERVIDOR OFFLINE";
  }
}

function formatBRL(value) {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function updateMetrics(patients) {
  const activePatients = patients.filter((p) => p.active);
  const socialCount = activePatients.filter((p) => p.is_social_tier).length;

  const monthlyRevenue = activePatients.reduce((total, p) => {
    const multiplier = p.frequency === "Semanal" ? 4 : 2;
    return total + p.session_fee * multiplier;
  }, 0);

  document.getElementById("metric-active").textContent = activePatients.length;
  document.getElementById("metric-revenue").textContent = formatBRL(monthlyRevenue);
  document.getElementById("metric-social").textContent = `${socialCount} / ${activePatients.length}`;
  document.getElementById("total-count").textContent = `${patients.length} registro(s)`;
}

async function loadPatients() {
  const res = await fetch("/api/patients/");
  const patients = await res.json();
  updateMetrics(patients);

  if (patients.length === 0) {
    listEl.innerHTML = `<div class="empty-state">Nenhum horário cadastrado ainda. Adicione o primeiro atendimento ao lado para gravar no banco.</div>`;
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

  const payload = {
    name: document.getElementById("name").value.trim(),
    modality: document.getElementById("modality").value,
    frequency: document.getElementById("frequency").value,
    preferred_day: document.getElementById("preferred_day").value,
    preferred_time: document.getElementById("preferred_time").value,
    session_fee: parseFloat(document.getElementById("session_fee").value),
    is_social_tier: document.getElementById("is_social_tier").checked,
  };

  await fetch("/api/patients/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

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
  await fetch(`/api/patients/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ active: nextState }),
  });
  await loadPatients();
}

async function removePatient(id) {
  await fetch(`/api/patients/${id}`, { method: "DELETE" });
  await loadPatients();
}

checkServer();
loadPatients();