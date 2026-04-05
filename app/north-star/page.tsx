export default function NorthStarPage() {
  return (
    <main className="min-h-full bg-slate-50 p-6 md:p-8">
      <div className="mx-auto max-w-4xl">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">North Star</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
          Strategic direction and corporate priorities — the anchor from which OKRs and delivery
          portfolios are aligned.
        </p>
        <div className="mt-10 rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <p className="text-sm text-slate-500">
            North Star narrative and measures will appear here. This section sits ahead of OKRs in
            the executive flow: vision → objectives → portfolios → projects.
          </p>
        </div>
      </div>
    </main>
  );
}
