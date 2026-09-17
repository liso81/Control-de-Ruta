"use client";

import { useEffect, useState } from "react";
import { formatearMonto } from "@/lib/formato";
import type { Camion, Turno, Movimiento, TipoMovimiento } from "@/lib/tipos";

const CATEGORIAS_GASTO = [
  "Policía",
  "Ponchera",
  "Salario de motorista",
  "Salario de ayudante",
  "Alimentación",
  "Gastos de reparaciones menores",
  "Otros",
];
const MATERIALES = ["Arena", "Tierra", "Piedra", "Escombro", "Ripio", "Otro"];
const DENOMINACIONES = [5000, 2000, 1000, 500, 200];

export default function Home() {
  const [cargando, setCargando] = useState(true);
  const [camion, setCamion] = useState<Camion | null>(null);
  const [camiones, setCamiones] = useState<Camion[]>([]);
  const [errorCamiones, setErrorCamiones] = useState("");
  const [turno, setTurno] = useState<Turno | null>(null);
  const [pideNombre, setPideNombre] = useState(false);
  const [nombreInput, setNombreInput] = useState("");
  const [movimientos, setMovimientos] = useState<Movimiento[]>([]);
  const [tab, setTab] = useState<"resumen" | "compras" | "viajes" | "gastos">("resumen");
  const [error, setError] = useState("");

  useEffect(() => {
    iniciar();
  }, []);

  async function iniciar() {
    const camionGuardado = localStorage.getItem("camion_id");
    if (!camionGuardado) {
      // Si este teléfono ya fue aprobado antes (aunque haya tocado "Salir"),
      // lo reconocemos solo, sin pedir el link de invitación de nuevo.
      const deviceId = localStorage.getItem("device_id");
      if (deviceId) {
        const resEstado = await fetch(`/api/unirse/estado?device_id=${deviceId}`);
        const jsonEstado = await resEstado.json();
        if (jsonEstado.estado === "aprobado" && jsonEstado.camion_id) {
          localStorage.setItem("camion_id", jsonEstado.camion_id);
          await cargarCamionYTurno(jsonEstado.camion_id);
          return;
        }
      }

      const res = await fetch("/api/camiones");
      const json = await res.json();
      if (json.error) setErrorCamiones(json.error);
      setCamiones(json.camiones ?? []);
      setCargando(false);
      return;
    }
    await cargarCamionYTurno(camionGuardado);
  }

  async function recargarCamion(camionId: string) {
    const res = await fetch(`/api/camiones?camion_id=${camionId}`);
    const json = await res.json();
    const actualizado = (json.camiones ?? []).find((c: Camion) => c.id === camionId);
    if (actualizado) setCamion(actualizado);
    return actualizado as Camion | undefined;
  }

  async function cargarCamionYTurno(camionId: string) {
    setCargando(true);
    const encontrado = await recargarCamion(camionId);
    if (!encontrado) {
      localStorage.removeItem("camion_id");
      setCargando(false);
      iniciar();
      return;
    }
    await abrirORetomarTurno(camionId);
    setCargando(false);
  }

  async function abrirORetomarTurno(camionId: string, choferNombre?: string) {
    const res = await fetch("/api/turnos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ camion_id: camionId, chofer_nombre: choferNombre }),
    });
    const json = await res.json();

    if (json.requiereNombre) {
      setPideNombre(true);
      return;
    }

    if (json.turno) {
      setTurno(json.turno);
      setPideNombre(false);
      await cargarMovimientos(json.turno.id);
    }
  }

  async function cargarMovimientos(turnoId: string) {
    const res = await fetch(`/api/movimientos?turno_id=${turnoId}`);
    const json = await res.json();
    setMovimientos(json.movimientos ?? []);
  }

  function vincularCamion(c: Camion) {
    localStorage.setItem("camion_id", c.id);
    setCamion(c);
    abrirORetomarTurno(c.id);
  }

  function confirmarNombre() {
    if (!nombreInput.trim() || !camion) return;
    abrirORetomarTurno(camion.id, nombreInput.trim());
  }

  async function registrarMovimiento(datos: Partial<Movimiento> & { tipo: TipoMovimiento }) {
    if (!turno || !camion) return false;
    setError("");
    const res = await fetch("/api/movimientos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...datos, turno_id: turno.id, camion_id: camion.id }),
    });
    const json = await res.json();
    if (json.error) {
      setError(json.error);
      if (json.error.includes("efectivo disponible")) {
        window.alert("⚠️ " + json.error);
      }
      return false;
    }
    await Promise.all([cargarMovimientos(turno.id), recargarCamion(camion.id)]);
    return true;
  }

  async function eliminarMovimiento(id: string) {
    if (!turno || !camion) return false;
    setError("");
    const res = await fetch(`/api/movimientos/${id}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (json.error) {
      setError(json.error);
      return false;
    }
    await Promise.all([cargarMovimientos(turno.id), recargarCamion(camion.id)]);
    return true;
  }

  async function editarMovimiento(id: string, datos: Partial<Movimiento>) {
    if (!turno || !camion) return false;
    setError("");
    const res = await fetch(`/api/movimientos/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...datos, camion_id: camion.id }),
    });
    const json = await res.json();
    if (json.error) {
      setError(json.error);
      if (json.error.includes("efectivo disponible")) {
        window.alert("⚠️ " + json.error);
      }
      return false;
    }
    await Promise.all([cargarMovimientos(turno.id), recargarCamion(camion.id)]);
    return true;
  }

  // --- Cálculos del resumen ---
  const viajes = movimientos.filter((m) => m.tipo === "venta");
  const compras = movimientos.filter((m) => m.tipo === "compra_agua" || m.tipo === "compra_gasoleo");
  const cantidadViajes = viajes.length;
  const gastos = movimientos.filter((m) => m.tipo === "gasto");

  const viajesEfectivo = viajes.reduce((acc, m) => acc + (m.efectivo ?? 0), 0);
  const viajesTransferencia = viajes.reduce((acc, m) => acc + (m.transferencia ?? 0), 0);
  const viajesCredito = viajes.reduce((acc, m) => acc + (m.credito ?? 0), 0);
  const viajesTotales = viajes.reduce((acc, m) => acc + (m.efectivo ?? 0) + (m.transferencia ?? 0) + (m.credito ?? 0), 0);
  const totalCompras = compras.reduce((acc, m) => acc + (m.monto ?? 0), 0);
  const totalGastos = gastos.reduce((acc, m) => acc + (m.monto ?? 0), 0);
  const totalM3TransportadosHoy = viajes.reduce((acc, m) => acc + (m.litros ?? 0), 0);

  const saldoInicial = turno?.saldo_inicial ?? 0;
  const fondoDueno = turno?.fondo_dueno ?? 0;
  const efectivoDisponible = saldoInicial + fondoDueno + viajesEfectivo - totalCompras - totalGastos;

  if (cargando) {
    return (
      <main className="min-h-screen flex items-center justify-center" style={{ background: "var(--color-bg)" }}>
        <p className="text-[var(--color-ink-soft)]">Cargando...</p>
      </main>
    );
  }

  if (!camion) {
    return (
      <main className="min-h-screen p-6 max-w-md mx-auto" style={{ background: "var(--color-bg)" }}>
        <div className="w-12 h-12 rounded-2xl bg-[var(--color-accent)] flex items-center justify-center mb-5">
          <span className="text-white text-xl font-display font-bold">CB</span>
        </div>
        <h1 className="font-display text-2xl font-bold mb-1 text-[var(--color-ink)]">Vincular este dispositivo</h1>
        <p className="text-sm text-[var(--color-ink-soft)] mb-5">Elegí a qué camión pertenece este teléfono. Esta elección queda guardada.</p>
        <div className="space-y-2">
          {camiones.map((c) => (
            <button
              key={c.id}
              onClick={() => vincularCamion(c)}
              className="w-full bg-white rounded-2xl border border-[var(--color-border)] shadow-sm p-4 text-left active:scale-[0.98] transition"
            >
              <div className="font-display font-semibold text-[var(--color-ink)]">{c.matricula || c.nombre}</div>
              <div className="text-sm text-[var(--color-ink-soft)]">{c.nombre}</div>
            </button>
          ))}
          {camiones.length === 0 && (
            <p className="text-[var(--color-ink-soft)]">{errorCamiones || "No hay camiones cargados todavía."}</p>
          )}
        </div>
      </main>
    );
  }

  if (pideNombre) {
    return (
      <main className="min-h-screen p-6 max-w-md mx-auto flex flex-col justify-center gap-4">
        <h1 className="font-display text-2xl font-bold text-[var(--color-ink)]">{camion.matricula || camion.nombre}</h1>
        <p className="text-sm text-[var(--color-ink-soft)]">¿Quién maneja hoy?</p>
        <input
          type="text"
          value={nombreInput}
          onChange={(e) => setNombreInput(e.target.value)}
          placeholder="Nombre del motorista"
          className="bg-white rounded-2xl border border-[var(--color-border)] shadow-sm p-4"
        />
        <button onClick={confirmarNombre} className="bg-[var(--color-accent)] text-white rounded-lg p-3 font-semibold">
          Empezar turno
        </button>
      </main>
    );
  }

  if (!turno) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <p className="text-[var(--color-ink-soft)]">Cargando turno...</p>
      </main>
    );
  }

  function salir() {
    localStorage.removeItem("camion_id");
    // OJO: a propósito NO borramos "device_id" — así, si este teléfono ya
    // fue aprobado, se re-vincula solo al volver a entrar, sin pedir el
    // link de invitación de nuevo.
    window.location.reload();
  }

  return (
    <main className="min-h-screen p-4 max-w-md mx-auto" style={{ background: "var(--color-bg)" }}>
      <div className="flex justify-between items-start mb-1">
        <h1 className="font-display text-3xl font-bold text-[var(--color-ink)]">CONTROL DE BASCULANTES</h1>
        <button
          onClick={salir}
          className="text-xs font-medium rounded-xl border border-[var(--color-border)] px-3 py-1.5 active:scale-95 transition bg-white"
        >
          Salir
        </button>
      </div>
      <p className="text-[var(--color-ink-soft)] mb-4">
        {turno.chofer_nombre} · {camion.matricula || camion.nombre}
      </p>

      <div className="grid grid-cols-4 gap-2 mb-4">
        {([
          ["resumen", "Resumen"],
          ["compras", "Material"],
          ["viajes", "Viajes"],
          ["gastos", "Gastos"],
        ] as const).map(([t, etiqueta]) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`rounded-xl px-3 py-2 text-sm font-medium border transition ${tab === t ? "bg-[var(--color-accent)] text-white border-[var(--color-accent)]" : "bg-white border-[var(--color-border)] text-[var(--color-ink)]"}`}
          >
            {etiqueta}
          </button>
        ))}
      </div>

      {error && <p className="text-[var(--color-danger)] text-sm mb-3">{error}</p>}

      {tab === "resumen" && (
        <TabResumen
          turno={turno}
          saldoInicial={saldoInicial}
          fondoDueno={fondoDueno}
          viajesEfectivo={viajesEfectivo}
          viajesTransferencia={viajesTransferencia}
          viajesCredito={viajesCredito}
          viajesTotales={viajesTotales}
          cantidadViajes={cantidadViajes}
          totalM3TransportadosHoy={totalM3TransportadosHoy}
          totalCompras={totalCompras}
          totalGastos={totalGastos}
          efectivoDisponible={efectivoDisponible}
          onGuardarFondo={(monto) => registrarFondo(turno, monto, setTurno)}
          onCerrarDia={(entregado, remanente, desglose) => cerrarDia(turno, entregado, remanente, desglose, setTurno)}
        />
      )}

      {tab === "compras" && (
        <TabMaterial movimientos={compras} onRegistrar={registrarMovimiento} onEditar={editarMovimiento} onEliminar={eliminarMovimiento} />
      )}

      {tab === "viajes" && (
        <TabViajes movimientos={viajes} onRegistrar={registrarMovimiento} onEditar={editarMovimiento} onEliminar={eliminarMovimiento} />
      )}

      {tab === "gastos" && (
        <TabGastos movimientos={gastos} onRegistrar={registrarMovimiento} onEditar={editarMovimiento} onEliminar={eliminarMovimiento} />
      )}
    </main>
  );
}

async function registrarFondo(turno: Turno, monto: number, setTurno: (t: Turno) => void) {
  const res = await fetch("/api/turnos/fondo", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ turno_id: turno.id, fondo_dueno: monto }),
  });
  const json = await res.json();
  if (json.turno) setTurno(json.turno);
}

async function cerrarDia(
  turno: Turno,
  entregado: number,
  remanente: number,
  desglose: Record<number, number>,
  setTurno: (t: Turno) => void
) {
  const res = await fetch("/api/turnos/cerrar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ turno_id: turno.id, efectivo_entregado: entregado, remanente, desglose_efectivo: desglose }),
  });
  const json = await res.json();
  if (json.turno) setTurno(json.turno);
}

function TabResumen({
  turno,
  saldoInicial,
  fondoDueno,
  viajesEfectivo,
  viajesTransferencia,
  viajesCredito,
  viajesTotales,
  cantidadViajes,
  totalM3TransportadosHoy,
  totalCompras,
  totalGastos,
  efectivoDisponible,
  onGuardarFondo,
  onCerrarDia,
}: {
  turno: Turno;
  saldoInicial: number;
  fondoDueno: number;
  viajesEfectivo: number;
  viajesTransferencia: number;
  viajesCredito: number;
  viajesTotales: number;
  cantidadViajes: number;
  totalM3TransportadosHoy: number;
  totalCompras: number;
  totalGastos: number;
  efectivoDisponible: number;
  onGuardarFondo: (monto: number) => void;
  onCerrarDia: (entregado: number, remanente: number, desglose: Record<number, number>) => void;
}) {
  const [fondoInput, setFondoInput] = useState("");
  const [billetes, setBilletes] = useState<Record<number, string>>(
    Object.fromEntries(DENOMINACIONES.map((d) => [d, ""]))
  );
  const cerrado = turno.estado === "cerrado";

  const entregado = DENOMINACIONES.reduce((acc, d) => acc + d * (parseInt(billetes[d]) || 0), 0);
  const remanente = efectivoDisponible - entregado;

  function actualizarBillete(denom: number, valor: string) {
    setBilletes((prev) => ({ ...prev, [denom]: valor }));
  }

  return (
    <div className="space-y-2">
      <p>Día — {turno.fecha}</p>
      <Fila label="Saldo inicial" valor={saldoInicial} />
      <Fila label="Fondo añadido" valor={fondoDueno} />
      <Fila label="Ingresos en efectivo" valor={viajesEfectivo} />
      <Fila label="Ingresos por transferencia" valor={viajesTransferencia} />
      <Fila label="Ingresos a crédito (cuentas x cobrar)" valor={viajesCredito} />
      <Fila label="Ingresos totales (todos los viajes)" valor={viajesTotales} />
      <Fila label="Compras (material y gasóleo)" valor={totalCompras} />
      <div className="flex justify-between border-b pb-1 text-[var(--color-ink)]">
        <span>Viajes realizados hoy</span>
        <span>{cantidadViajes}</span>
      </div>
      <div className="flex justify-between border-b pb-1 text-[var(--color-ink)]">
        <span>Material transportado hoy</span>
        <span>{totalM3TransportadosHoy.toFixed(2)} m³</span>
      </div>
      <Fila label="Otros gastos" valor={totalGastos} />
      <Fila label="Efectivo disponible" valor={efectivoDisponible} negrita />

      {!cerrado && (
        <>
          <div className="pt-3">
            <p className="font-display font-semibold text-[var(--color-ink)]">Fondo que te dio el dueño hoy</p>
            <div className="flex gap-2 mt-1">
              <input
                type="number"
                value={fondoInput}
                onChange={(e) => setFondoInput(e.target.value)}
                placeholder="0.00"
                className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2 flex-1"
              />
              <button
                onClick={() => {
                  onGuardarFondo(parseFloat(fondoInput) || 0);
                  setFondoInput("");
                }}
                className="rounded-xl border border-[var(--color-border)] bg-white px-3 font-semibold text-[var(--color-ink)] active:scale-95 transition"
              >
                Guardar fondo
              </button>
            </div>
          </div>

          <div className="pt-3">
            <p className="font-display font-semibold text-[var(--color-ink)]">Cerrar día / Liquidar</p>
            <p className="text-sm text-[var(--color-ink-soft)] mb-1">Desglose de efectivo entregado</p>
            <div className="space-y-1">
              {DENOMINACIONES.map((d) => (
                <div key={d} className="flex items-center gap-2">
                  <span className="w-16 text-sm">{d}</span>
                  <input
                    type="number"
                    value={billetes[d]}
                    onChange={(e) => actualizarBillete(d, e.target.value)}
                    placeholder="0"
                    className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2 flex-1"
                  />
                  <span className="w-24 text-sm text-right text-[var(--color-ink-soft)]">
                    = {(d * (parseInt(billetes[d]) || 0)).toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
            <p className="mt-2">
              Total entregado: <strong>{entregado.toFixed(2)}</strong>
            </p>
            <p>
              Remanente (pasa a mañana): <strong>{remanente.toFixed(2)}</strong>
            </p>
            <button
              onClick={() => {
                const desglose = Object.fromEntries(DENOMINACIONES.map((d) => [d, parseInt(billetes[d]) || 0]));
                onCerrarDia(entregado, remanente, desglose);
              }}
              className="w-full rounded-xl bg-[var(--color-accent)] text-white font-semibold py-2.5 mt-2 active:scale-[0.98] transition"
            >
              Cerrar día
            </button>
          </div>
        </>
      )}

      {cerrado && (
        <div className="pt-3">
          <p className="text-[var(--color-ok)] font-display font-semibold">
            Día cerrado. Efectivo entregado: {turno.efectivo_entregado?.toFixed(2)} · Remanente: {turno.remanente?.toFixed(2)}
          </p>
          {turno.desglose_efectivo && (
            <div className="text-sm text-[var(--color-ink-soft)] mt-1">
              {Object.entries(turno.desglose_efectivo as Record<string, number>)
                .filter(([, cant]) => cant > 0)
                .map(([denom, cant]) => (
                  <p key={denom}>
                    {cant} × {denom} = {(Number(denom) * cant).toFixed(2)}
                  </p>
                ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Fila({ label, valor, negrita }: { label: string; valor: number; negrita?: boolean }) {
  return (
    <div className={`flex justify-between border-b pb-1 ${negrita ? "font-bold" : ""}`}>
      <span>{label}</span>
      <span>{valor.toFixed(2)}</span>
    </div>
  );
}

function TabMaterial({
  movimientos,
  onRegistrar,
  onEditar,
  onEliminar,
}: {
  movimientos: Movimiento[];
  onRegistrar: (datos: Partial<Movimiento> & { tipo: TipoMovimiento }) => Promise<boolean>;
  onEditar: (id: string, datos: Partial<Movimiento>) => Promise<boolean>;
  onEliminar: (id: string) => Promise<boolean>;
}) {
  const [materialCompra, setMaterialCompra] = useState(MATERIALES[0]);
  const [valorMaterial, setValorMaterial] = useState("");
  const [esGratis, setEsGratis] = useState(false);
  const [precioGasoleo, setPrecioGasoleo] = useState("");
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [montoEdit, setMontoEdit] = useState("");
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);
  const [procesandoMaterial, setProcesandoMaterial] = useState(false);
  const [procesandoGasoleo, setProcesandoGasoleo] = useState(false);

  async function registrarCompraMaterial() {
    if (procesandoMaterial) return; // evita doble-toque mientras procesa
    setProcesandoMaterial(true);
    try {
      await onRegistrar({
        tipo: "compra_agua",
        monto: esGratis ? 0 : parseFloat(valorMaterial) || 0,
        categoria: esGratis ? `${materialCompra} (gratis)` : materialCompra,
      });
      setValorMaterial("");
      setEsGratis(false);
    } finally {
      setProcesandoMaterial(false);
    }
  }

  function empezarEdicion(m: Movimiento) {
    setEditandoId(m.id);
    setMontoEdit(String(m.monto ?? ""));
  }

  async function guardarEdicion(m: Movimiento) {
    const ok = await onEditar(m.id, { monto: parseFloat(montoEdit) || 0 });
    if (ok) setEditandoId(null);
  }

  return (
    <div className="space-y-4">
      <div>
        <p className="font-display font-semibold text-[var(--color-ink)]">🪨 Material</p>

        <p className="text-sm text-[var(--color-ink-soft)] mt-2">Tipo de material</p>
        <select
          value={materialCompra}
          onChange={(e) => setMaterialCompra(e.target.value)}
          className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2.5 text-[15px] mt-1"
        >
          {MATERIALES.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>

        <label className="flex items-center gap-2 mt-2 mb-1">
          <input
            type="checkbox"
            checked={esGratis}
            onChange={(e) => setEsGratis(e.target.checked)}
            className="w-4 h-4 accent-[var(--color-accent)]"
          />
          <span className="text-sm text-[var(--color-ink)]">
            🎁 Este material es gratis (cortesía del proveedor)
          </span>
        </label>

        {!esGratis && (
          <>
            <p className="text-sm text-[var(--color-ink-soft)]">Valor de la compra</p>
            <input
              type="number"
              value={valorMaterial}
              onChange={(e) => setValorMaterial(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2.5 text-[15px] mt-1"
            />
          </>
        )}

        <button
          onClick={registrarCompraMaterial}
          disabled={procesandoMaterial}
          className="w-full rounded-xl bg-[var(--color-accent)] text-white font-semibold py-2.5 mt-2 active:scale-[0.98] transition disabled:opacity-40"
        >
          {procesandoMaterial ? "Procesando..." : esGratis ? "Registrar material gratis" : "Registrar compra de material"}
        </button>
      </div>

      <div>
        <p className="font-display font-semibold text-[var(--color-ink)]">⛽ Gasóleo (diésel)</p>
        <p className="text-sm text-[var(--color-ink-soft)]">Precio total</p>
        <input
          type="number"
          value={precioGasoleo}
          onChange={(e) => setPrecioGasoleo(e.target.value)}
          placeholder="0.00"
          className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2.5 text-[15px] mt-1"
        />
        <button
          onClick={async () => {
            if (procesandoGasoleo) return;
            setProcesandoGasoleo(true);
            try {
              await onRegistrar({ tipo: "compra_gasoleo", monto: parseFloat(precioGasoleo) || 0 });
              setPrecioGasoleo("");
            } finally {
              setProcesandoGasoleo(false);
            }
          }}
          disabled={procesandoGasoleo}
          className="w-full rounded-xl bg-[var(--color-accent)] text-white font-semibold py-2.5 mt-2 active:scale-[0.98] transition disabled:opacity-40"
        >
          {procesandoGasoleo ? "Procesando..." : "Registrar compra de gasóleo"}
        </button>
      </div>

      <div className="pt-3 space-y-1">
        {movimientos.length === 0 && <p className="text-[var(--color-ink-soft)]">Sin registros hoy</p>}
        {movimientos.map((m) => (
          <div key={m.id} className="text-sm border-b pb-2">
            {editandoId === m.id ? (
              <div className="space-y-1 py-1">
                <input
                  type="number"
                  value={montoEdit}
                  onChange={(e) => setMontoEdit(e.target.value)}
                  className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] focus:border-transparent"
                />
                <div className="flex gap-2">
                  <button onClick={() => guardarEdicion(m)} className="rounded-xl bg-[var(--color-accent)] text-white px-3 py-2 font-semibold flex-1 active:scale-[0.98] transition">
                    Guardar
                  </button>
                  <button onClick={() => setEditandoId(null)} className="rounded-xl border border-[var(--color-border)] bg-white text-[var(--color-ink)] px-3 py-2 font-semibold flex-1 active:scale-[0.98] transition">
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex justify-between items-center">
                <span>{m.tipo === "compra_agua" ? m.categoria || "Material" : "Gasóleo"}</span>
                <span className="flex items-center gap-2">
                  {formatearMonto(m.monto ?? 0)}
                  <button onClick={() => empezarEdicion(m)} className="text-xs font-medium rounded-lg border border-[var(--color-border)] bg-white px-2 py-1 active:scale-95 transition">
                    Editar
                  </button>
                  <button
                    onClick={async () => {
                      if (!window.confirm(`¿Eliminar esta compra de ${formatearMonto(m.monto ?? 0)}? No se puede deshacer.`)) return;
                      setEliminandoId(m.id);
                      await onEliminar(m.id);
                      setEliminandoId(null);
                    }}
                    disabled={eliminandoId === m.id}
                    className="text-xs font-medium rounded-lg border border-[var(--color-danger)] text-[var(--color-danger)] bg-white px-2 py-1 active:scale-95 transition disabled:opacity-50"
                  >
                    {eliminandoId === m.id ? "..." : "Eliminar"}
                  </button>
                </span>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function TabViajes({
  movimientos,
  onRegistrar,
  onEditar,
  onEliminar,
}: {
  movimientos: Movimiento[];
  onRegistrar: (datos: Partial<Movimiento> & { tipo: TipoMovimiento }) => Promise<boolean>;
  onEditar: (id: string, datos: Partial<Movimiento>) => Promise<boolean>;
  onEliminar: (id: string) => Promise<boolean>;
}) {
  const [material, setMaterial] = useState(MATERIALES[0]);
  const [m3, setM3] = useState("");
  const [origen, setOrigen] = useState("");
  const [destino, setDestino] = useState("");
  const [efectivo, setEfectivo] = useState("");
  const [transferencia, setTransferencia] = useState("");
  const [credito, setCredito] = useState("");
  const [clienteTelefono, setClienteTelefono] = useState("");
  const [errorLocal, setErrorLocal] = useState("");
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);
  const [procesandoViaje, setProcesandoViaje] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [edit, setEdit] = useState<{
    material: string;
    m3: string;
    origen: string;
    destino: string;
    efectivo: string;
    transferencia: string;
    credito: string;
    clienteTelefono: string;
  } | null>(null);

  const importeTotal = (parseFloat(efectivo) || 0) + (parseFloat(transferencia) || 0) + (parseFloat(credito) || 0);
  const m3Num = parseFloat(m3) || 0;
  const tieneCredito = (parseFloat(credito) || 0) > 0;
  const faltanDatosCliente = tieneCredito && (!destino.trim() || !clienteTelefono.trim());
  const importeEnCero = importeTotal <= 0;

  function combinarNota(origenTxt: string, destinoTxt: string) {
    if (origenTxt.trim() && destinoTxt.trim()) return `${origenTxt.trim()} → ${destinoTxt.trim()}`;
    return destinoTxt.trim() || origenTxt.trim() || null;
  }

  async function registrar() {
    if (procesandoViaje) return; // evita doble-toque mientras procesa
    setErrorLocal("");

    if (importeEnCero) {
      setErrorLocal("El importe total no puede ser 0. Cargá efectivo, transferencia o crédito.");
      return;
    }
    if (faltanDatosCliente) {
      setErrorLocal("Para viajes a crédito hace falta el destino/cliente y el teléfono.");
      return;
    }

    setProcesandoViaje(true);
    try {
      const ok = await onRegistrar({
        tipo: "venta",
        litros: m3Num,
        precio_litro: m3Num > 0 ? importeTotal / m3Num : null,
        monto: importeTotal,
        efectivo: parseFloat(efectivo) || 0,
        transferencia: parseFloat(transferencia) || 0,
        credito: parseFloat(credito) || 0,
        categoria: material,
        cliente_nota: combinarNota(origen, destino),
        cliente_telefono: clienteTelefono || null,
      });
      if (ok) {
        setM3("");
        setOrigen("");
        setDestino("");
        setEfectivo("");
        setTransferencia("");
        setCredito("");
        setClienteTelefono("");
      }
    } finally {
      setProcesandoViaje(false);
    }
  }

  function empezarEdicion(m: Movimiento) {
    setEditandoId(m.id);
    const nota = m.cliente_nota ?? "";
    const [origenNota, destinoNota] = nota.includes(" → ") ? nota.split(" → ") : ["", nota];
    setEdit({
      material: m.categoria && MATERIALES.includes(m.categoria) ? m.categoria : MATERIALES[0],
      m3: String(m.litros ?? ""),
      origen: origenNota,
      destino: destinoNota,
      efectivo: String(m.efectivo ?? ""),
      transferencia: String(m.transferencia ?? ""),
      credito: String(m.credito ?? ""),
      clienteTelefono: m.cliente_telefono ?? "",
    });
  }

  async function guardarEdicion(m: Movimiento) {
    if (!edit) return;
    const m3E = parseFloat(edit.m3) || 0;
    const importeE = (parseFloat(edit.efectivo) || 0) + (parseFloat(edit.transferencia) || 0) + (parseFloat(edit.credito) || 0);
    const ok = await onEditar(m.id, {
      litros: m3E,
      precio_litro: m3E > 0 ? importeE / m3E : null,
      monto: importeE,
      efectivo: parseFloat(edit.efectivo) || 0,
      transferencia: parseFloat(edit.transferencia) || 0,
      credito: parseFloat(edit.credito) || 0,
      categoria: edit.material,
      cliente_nota: combinarNota(edit.origen, edit.destino),
      cliente_telefono: edit.clienteTelefono || null,
    });
    if (ok) setEditandoId(null);
  }

  return (
    <div className="space-y-2">
      <p className="text-sm text-[var(--color-ink-soft)]">Material transportado</p>
      <select
        value={material}
        onChange={(e) => setMaterial(e.target.value)}
        className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] focus:border-transparent"
      >
        {MATERIALES.map((mat) => (
          <option key={mat} value={mat}>
            {mat}
          </option>
        ))}
      </select>

      <p className="text-sm text-[var(--color-ink-soft)]">Metros cúbicos (m³)</p>
      <input
        type="number"
        value={m3}
        onChange={(e) => setM3(e.target.value)}
        placeholder="0"
        className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] focus:border-transparent"
      />

      <p className="text-sm text-[var(--color-ink-soft)]">Origen (cantera/depósito, opcional)</p>
      <input
        type="text"
        value={origen}
        onChange={(e) => setOrigen(e.target.value)}
        placeholder="Ej: Cantera Norte"
        className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] focus:border-transparent"
      />

      <p className="text-sm text-[var(--color-ink-soft)]">
        Destino / Cliente (obra) {tieneCredito ? "(obligatorio para crédito)" : "(opcional)"}
      </p>
      <input
        type="text"
        value={destino}
        onChange={(e) => setDestino(e.target.value)}
        placeholder="Ej: Obra Los Pinos"
        className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] focus:border-transparent"
      />

      {tieneCredito && (
        <>
          <p className="text-sm text-[var(--color-ink-soft)]">Teléfono del cliente (obligatorio para crédito)</p>
          <input
            type="tel"
            value={clienteTelefono}
            onChange={(e) => setClienteTelefono(e.target.value)}
            placeholder="Ej: 923 456 789"
            className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] focus:border-transparent"
          />
        </>
      )}

      <p className="font-semibold pt-2">Pago (se puede dividir)</p>
      <p className="text-sm text-[var(--color-ink-soft)]">Efectivo</p>
      <input
        type="number"
        value={efectivo}
        onChange={(e) => setEfectivo(e.target.value)}
        placeholder="0.00"
        className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] focus:border-transparent"
      />
      <p className="text-sm text-[var(--color-ink-soft)]">Transferencia</p>
      <input
        type="number"
        value={transferencia}
        onChange={(e) => setTransferencia(e.target.value)}
        placeholder="0.00"
        className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] focus:border-transparent"
      />
      <p className="text-sm text-[var(--color-ink-soft)]">Crédito</p>
      <input
        type="number"
        value={credito}
        onChange={(e) => setCredito(e.target.value)}
        placeholder="0.00"
        className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] focus:border-transparent"
      />

      <p className="pt-1">
        Importe total: <strong>{importeTotal.toFixed(2)}</strong>
      </p>
      {errorLocal && <p className="text-[var(--color-danger)] text-sm">{errorLocal}</p>}

      <button
        onClick={registrar}
        disabled={faltanDatosCliente || importeEnCero || procesandoViaje}
        className="w-full rounded-xl bg-[var(--color-accent)] text-white font-semibold py-2.5 active:scale-[0.98] transition disabled:opacity-40"
      >
        {procesandoViaje ? "Procesando..." : "Registrar viaje"}
      </button>

      <div className="pt-3 space-y-1">
        {movimientos.length === 0 && <p className="text-[var(--color-ink-soft)]">Sin registros hoy</p>}
        {movimientos.map((m) => (
          <div key={m.id} className="text-sm border-b pb-2">
            {editandoId === m.id && edit ? (
              <div className="space-y-1 py-1">
                <p className="text-xs font-medium text-[var(--color-ink-soft)] mb-1 block">Material</p>
                <select
                  value={edit.material}
                  onChange={(e) => setEdit({ ...edit, material: e.target.value })}
                  className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] focus:border-transparent"
                >
                  {MATERIALES.map((mat) => (
                    <option key={mat} value={mat}>
                      {mat}
                    </option>
                  ))}
                </select>
                <p className="text-xs font-medium text-[var(--color-ink-soft)] mb-1 block">Metros cúbicos (m³)</p>
                <input
                  type="number"
                  value={edit.m3}
                  onChange={(e) => setEdit({ ...edit, m3: e.target.value })}
                  className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] focus:border-transparent"
                />
                <p className="text-xs font-medium text-[var(--color-ink-soft)] mb-1 block">Origen</p>
                <input
                  type="text"
                  value={edit.origen}
                  onChange={(e) => setEdit({ ...edit, origen: e.target.value })}
                  className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] focus:border-transparent"
                />
                <p className="text-xs font-medium text-[var(--color-ink-soft)] mb-1 block">Destino / Cliente</p>
                <input
                  type="text"
                  value={edit.destino}
                  onChange={(e) => setEdit({ ...edit, destino: e.target.value })}
                  className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] focus:border-transparent"
                />
                <p className="text-xs font-medium text-[var(--color-ink-soft)] mb-1 block">Teléfono</p>
                <input
                  type="text"
                  value={edit.clienteTelefono}
                  onChange={(e) => setEdit({ ...edit, clienteTelefono: e.target.value })}
                  className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] focus:border-transparent"
                />
                <p className="text-xs font-medium text-[var(--color-ink-soft)] mb-1 block">Efectivo</p>
                <input
                  type="number"
                  value={edit.efectivo}
                  onChange={(e) => setEdit({ ...edit, efectivo: e.target.value })}
                  className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] focus:border-transparent"
                />
                <p className="text-xs font-medium text-[var(--color-ink-soft)] mb-1 block">Transferencia</p>
                <input
                  type="number"
                  value={edit.transferencia}
                  onChange={(e) => setEdit({ ...edit, transferencia: e.target.value })}
                  className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] focus:border-transparent"
                />
                <p className="text-xs font-medium text-[var(--color-ink-soft)] mb-1 block">Crédito</p>
                <input
                  type="number"
                  value={edit.credito}
                  onChange={(e) => setEdit({ ...edit, credito: e.target.value })}
                  className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] focus:border-transparent"
                />
                <div className="flex gap-2 pt-1">
                  <button onClick={() => guardarEdicion(m)} className="rounded-xl bg-[var(--color-accent)] text-white px-3 py-2 font-semibold flex-1 active:scale-[0.98] transition">
                    Guardar
                  </button>
                  <button onClick={() => setEditandoId(null)} className="rounded-xl border border-[var(--color-border)] bg-white text-[var(--color-ink)] px-3 py-2 font-semibold flex-1 active:scale-[0.98] transition">
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex justify-between items-center">
                <span>
                  viaje · {m.categoria ? `${m.categoria} · ` : ""}{m.litros} m³ {m.cliente_nota ? `· ${m.cliente_nota}` : ""}
                </span>
                <span className="flex items-center gap-2">
                  {formatearMonto(m.monto ?? 0)}
                  <button onClick={() => empezarEdicion(m)} className="text-xs font-medium rounded-lg border border-[var(--color-border)] bg-white px-2 py-1 active:scale-95 transition">
                    Editar
                  </button>
                  <button
                    onClick={async () => {
                      if (!window.confirm(`¿Eliminar este viaje de ${formatearMonto(m.monto ?? 0)}? No se puede deshacer.`)) return;
                      setEliminandoId(m.id);
                      await onEliminar(m.id);
                      setEliminandoId(null);
                    }}
                    disabled={eliminandoId === m.id}
                    className="text-xs font-medium rounded-lg border border-[var(--color-danger)] text-[var(--color-danger)] bg-white px-2 py-1 active:scale-95 transition disabled:opacity-50"
                  >
                    {eliminandoId === m.id ? "..." : "Eliminar"}
                  </button>
                </span>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function TabGastos({
  movimientos,
  onRegistrar,
  onEditar,
  onEliminar,
}: {
  movimientos: Movimiento[];
  onRegistrar: (datos: Partial<Movimiento> & { tipo: TipoMovimiento }) => Promise<boolean>;
  onEditar: (id: string, datos: Partial<Movimiento>) => Promise<boolean>;
  onEliminar: (id: string) => Promise<boolean>;
}) {
  const [categoria, setCategoria] = useState(CATEGORIAS_GASTO[0]);
  const [observacion, setObservacion] = useState("");
  const [monto, setMonto] = useState("");
  const [procesando, setProcesando] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [categoriaEdit, setCategoriaEdit] = useState("");
  const [observacionEdit, setObservacionEdit] = useState("");
  const [montoEdit, setMontoEdit] = useState("");
  const [guardandoEdit, setGuardandoEdit] = useState(false);
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);

  const esOtros = categoria === "Otros";
  const esOtrosEdit = categoriaEdit === "Otros";

  async function registrar() {
    if (procesando) return;
    setProcesando(true);
    try {
      const categoriaFinal = esOtros && observacion.trim() ? `Otros: ${observacion.trim()}` : categoria;
      const ok = await onRegistrar({ tipo: "gasto", categoria: categoriaFinal, monto: parseFloat(monto) || 0 });
      if (ok) {
        setMonto("");
        setObservacion("");
      }
    } finally {
      setProcesando(false);
    }
  }

  function empezarEdicion(m: Movimiento) {
    setEditandoId(m.id);
    const cat = m.categoria ?? "";
    if (cat.startsWith("Otros:")) {
      setCategoriaEdit("Otros");
      setObservacionEdit(cat.replace("Otros:", "").trim());
    } else if (CATEGORIAS_GASTO.includes(cat)) {
      setCategoriaEdit(cat);
      setObservacionEdit("");
    } else {
      setCategoriaEdit("Otros");
      setObservacionEdit(cat);
    }
    setMontoEdit(String(m.monto ?? ""));
  }

  async function guardarEdicion(m: Movimiento) {
    if (guardandoEdit) return;
    setGuardandoEdit(true);
    try {
      const categoriaFinal = esOtrosEdit && observacionEdit.trim() ? `Otros: ${observacionEdit.trim()}` : categoriaEdit;
      const ok = await onEditar(m.id, { categoria: categoriaFinal, monto: parseFloat(montoEdit) || 0 });
      if (ok) setEditandoId(null);
    } finally {
      setGuardandoEdit(false);
    }
  }

  async function eliminar(m: Movimiento) {
    if (eliminandoId) return;
    if (!window.confirm(`¿Eliminar este gasto de ${formatearMonto(m.monto ?? 0)}? No se puede deshacer.`)) return;
    setEliminandoId(m.id);
    try {
      await onEliminar(m.id);
    } finally {
      setEliminandoId(null);
    }
  }

  return (
    <div className="space-y-2">
      <p className="text-sm text-[var(--color-ink-soft)]">Categoría</p>
      <select value={categoria} onChange={(e) => setCategoria(e.target.value)} className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] focus:border-transparent">
        {CATEGORIAS_GASTO.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>

      {esOtros && (
        <>
          <p className="text-sm text-[var(--color-ink-soft)]">Observaciones</p>
          <input
            type="text"
            value={observacion}
            onChange={(e) => setObservacion(e.target.value)}
            placeholder="Describí el gasto"
            className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] focus:border-transparent"
          />
        </>
      )}

      <p className="text-sm text-[var(--color-ink-soft)]">Monto</p>
      <input
        type="number"
        value={monto}
        onChange={(e) => setMonto(e.target.value)}
        placeholder="0.00"
        className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] focus:border-transparent"
      />

      <button
        onClick={registrar}
        disabled={procesando}
        className="w-full rounded-xl bg-[var(--color-accent)] text-white font-semibold py-2.5 active:scale-[0.98] transition disabled:opacity-50"
      >
        {procesando ? "Procesando..." : "Registrar gasto"}
      </button>

      <div className="pt-3 space-y-1">
        {movimientos.length === 0 && <p className="text-[var(--color-ink-soft)]">Sin registros hoy</p>}
        {movimientos.map((m) => (
          <div key={m.id} className="text-sm border-b pb-2">
            {editandoId === m.id ? (
              <div className="space-y-1 py-1">
                <select
                  value={categoriaEdit}
                  onChange={(e) => setCategoriaEdit(e.target.value)}
                  className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] focus:border-transparent"
                >
                  {CATEGORIAS_GASTO.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                {esOtrosEdit && (
                  <input
                    type="text"
                    value={observacionEdit}
                    onChange={(e) => setObservacionEdit(e.target.value)}
                    placeholder="Describí el gasto"
                    className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] focus:border-transparent"
                  />
                )}
                <input
                  type="number"
                  value={montoEdit}
                  onChange={(e) => setMontoEdit(e.target.value)}
                  className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] focus:border-transparent"
                />
                <div className="flex gap-2">
                  <button
                    onClick={() => guardarEdicion(m)}
                    disabled={guardandoEdit}
                    className="rounded-xl bg-[var(--color-accent)] text-white px-3 py-2 font-semibold flex-1 active:scale-[0.98] transition disabled:opacity-50"
                  >
                    {guardandoEdit ? "Guardando..." : "Guardar"}
                  </button>
                  <button onClick={() => setEditandoId(null)} className="rounded-xl border border-[var(--color-border)] bg-white text-[var(--color-ink)] px-3 py-2 font-semibold flex-1 active:scale-[0.98] transition">
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex justify-between items-center">
                <span>{m.categoria}</span>
                <span className="flex items-center gap-2">
                  {formatearMonto(m.monto ?? 0)}
                  <button onClick={() => empezarEdicion(m)} className="text-xs font-medium rounded-lg border border-[var(--color-border)] bg-white px-2 py-1 active:scale-95 transition">
                    Editar
                  </button>
                  <button
                    onClick={() => eliminar(m)}
                    disabled={eliminandoId === m.id}
                    className="text-xs font-medium rounded-lg border border-[var(--color-danger)] text-[var(--color-danger)] bg-white px-2 py-1 active:scale-95 transition disabled:opacity-50"
                  >
                    {eliminandoId === m.id ? "..." : "Eliminar"}
                  </button>
                </span>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
