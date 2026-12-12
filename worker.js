const APP_ORIGIN = "https://az-finance-app.jngtbm9hg7.workers.dev";

function reply(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": APP_ORIGIN,
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    }
  });
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": APP_ORIGIN,
          "Access-Control-Allow-Methods": "GET, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type"
        }
      });
    }

    const origin = request.headers.get("Origin");
    if (origin && origin !== APP_ORIGIN) {
      return reply({ error: "Akses ditolak" }, 403);
    }

    const url = new URL(request.url);

    if (request.method !== "GET") {
      return reply({ error: "Method tidak diizinkan" }, 405);
    }

    if (url.pathname !== "/api/dashboard") {
      return reply({ error: "Endpoint tidak ditemukan" }, 404);
    }

    try {
      if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) {
        throw new Error("Pengaturan Supabase belum lengkap");
      }

      const period =
        url.searchParams.get("period") ||
        new Date().toISOString().slice(0, 7);

      if (!/^\d{4}-\d{2}$/.test(period)) {
        return reply({ error: "Format bulan harus YYYY-MM" }, 400);
      }

      const [year, month] = period.split("-").map(Number);
      const start = `${period}-01`;
      const end = new Date(Date.UTC(year, month, 1))
        .toISOString()
        .slice(0, 10);

      const params = new URLSearchParams();
      params.set("select", "scope,transaction_type,amount,category,description,transaction_date");
      params.set("scope", "eq.business");
      params.append("transaction_date", `gte.${start}`);
      params.append("transaction_date", `lt.${end}`);
      params.set("order", "transaction_date.asc");

      const base = env.SUPABASE_URL.replace(/\/$/, "");
      const key = env.SUPABASE_SECRET_KEY;

      const res = await fetch(
        `${base}/rest/v1/transactions?${params.toString()}`,
        {
          headers: {
            apikey: key,
            Authorization: `Bearer ${key}`
          }
        }
      );

      if (!res.ok) {
        throw new Error(await res.text());
      }

      const rows = await res.json();

      let income = 0;
      let expenses = 0;
      let materials = 0;
      let operations = 0;
      let wages = 0;

      for (const row of rows) {
        const amount = Number(row.amount || 0);
        const type = String(row.transaction_type || "").toLowerCase();
        const category = String(row.category || "").toLowerCase();

        if (type === "income" || type === "pemasukan") {
          if (!category.includes("pengembalian kasbon")) {
            income += amount;
          }
        }

        if (type === "expense" || type === "pengeluaran") {
          if (category.includes("pengembalian kasbon")) continue;

          expenses += amount;

          if (category.includes("bahan") || category.includes("material")) {
            materials += amount;
          } else if (category.includes("gaji") || category.includes("upah")) {
            wages += amount;
          } else {
            operations += amount;
          }
        }
      }

      return reply({
        period,
        total_income: income,
        total_expenses: expenses,
        materials,
        operations,
        wages,
        net_profit: income - expenses,
        transaction_count: rows.length
      });

    } catch (error) {
      return reply({ error: error.message }, 500);
    }
  }
};
