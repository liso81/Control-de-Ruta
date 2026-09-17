import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import type { Movimiento } from "@/lib/tipos";

export const dynamic = "force-dynamic";

function calcularEfectivoDisponible(
  saldoInicial: number,
  fondoDueno: number,
  movimientos: Movimiento[]
) {
  const ventasEfectivo = movimientos
    .filter((m) => m.tipo === "venta")
    .reduce((acc, m) => acc + (m.efectivo ?? 0), 0);
  const compras = movimientos
    .filter((m) => m.tipo === "compra_agua" || m.tipo === "compra_gasoleo")
    .reduce((acc, m) => acc + (m.monto ?? 0), 0);
  const gastos = movimientos
    .filter((m) => m.tipo === "gasto")
    .reduce((acc, m) => acc + (m.monto ?? 0), 0);

  return saldoInicial + fondoDueno + ventasEfectivo - compras - gastos;
}

export async function POST(request: Request) {
  const body = await request.json();
  const {
    turno_id,
    camion_id,
    tipo,
    litros,
    precio_litro,
    monto,
    efectivo,
    transferencia,
    credito,
    categoria,
    cliente_nota,
    cliente_telefono,
  } = body;

  if (!turno_id || !tipo) {
    return NextResponse.json({ error: "Faltan datos requeridos" }, { status: 400 });
  }

  if ((credito ?? 0) > 0 && (!cliente_nota || !cliente_telefono)) {
    return NextResponse.json(
      { error: "Para ventas a crédito hace falta el nombre y teléfono del cliente" },
      { status: 400 }
    );
  }

  if (tipo === "compra_agua" || tipo === "compra_gasoleo" || tipo === "gasto") {
    const { data: turno } = await supabaseAdmin
      .from("turnos")
      .select("saldo_inicial, fondo_dueno")
      .eq("id", turno_id)
      .single();

    const { data: movimientosExistentes } = await supabaseAdmin
      .from("movimientos")
      .select("*")
      .eq("turno_id", turno_id);

    if (turno) {
      const disponible = calcularEfectivoDisponible(
        turno.saldo_inicial ?? 0,
        turno.fondo_dueno ?? 0,
        (movimientosExistentes ?? []) as Movimiento[]
      );

      if ((monto ?? 0) > disponible) {
        return NextResponse.json(
          {
            error: `No hay suficiente efectivo disponible. Disponible: ${disponible.toFixed(2)}, intentaste registrar: ${(monto ?? 0).toFixed(2)}.`,
          },
          { status: 400 }
        );
      }
    }
  }

  const { data: movimiento, error: errorMovimiento } = await supabaseAdmin
    .from("movimientos")
    .insert({
      turno_id,
      tipo,
      litros: litros ?? null,
      precio_litro: precio_litro ?? null,
      monto: monto ?? null,
      efectivo: efectivo ?? 0,
      transferencia: transferencia ?? 0,
      credito: credito ?? 0,
      categoria: categoria ?? null,
      cliente_nota: cliente_nota ?? null,
      cliente_telefono: cliente_telefono ?? null,
    })
    .select()
    .single();

  if (errorMovimiento) {
    return NextResponse.json({ error: errorMovimiento.message }, { status: 500 });
  }

  // Si la venta tiene un componente a crédito, generamos la cuenta por
  // cobrar correspondiente, que va a quedar "pendiente" hasta que el dueño
  // registre el cobro desde el panel.
  if (tipo === "venta" && (credito ?? 0) > 0) {
    await supabaseAdmin.from("cuentas_por_cobrar").insert({
      movimiento_id: movimiento.id,
      camion_id: camion_id ?? null,
      cliente_nombre: cliente_nota,
      cliente_telefono: cliente_telefono ?? null,
      monto: credito,
      estado: "pendiente",
    });
  }

  return NextResponse.json({ movimiento });
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const turno_id = searchParams.get("turno_id");

  if (!turno_id) {
    return NextResponse.json({ error: "Falta turno_id" }, { status: 400 });
  }

  const { data, error } = await supabaseAdmin
    .from("movimientos")
    .select("*")
    .eq("turno_id", turno_id)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ movimientos: data });
}
