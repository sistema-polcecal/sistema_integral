import Link from "next/link";

const PESTANAS = [
  { href: "/agenda", nombre: "Calendario" },
  { href: "/agenda/tareas", nombre: "Tareas" },
] as const;

/**
 * El calendario y el tablero de tareas comparten el lugar por donde se entra: el
 * menú tiene una sola entrada, «Agenda».
 */
export default function PestanasDeLaAgenda({ activa }: { activa: (typeof PESTANAS)[number]["href"] }) {
  return (
    <nav aria-label="Secciones de la agenda" className="flex gap-4 border-b border-slate-200">
      {PESTANAS.map((p) => (
        <Link
          key={p.href}
          href={p.href}
          aria-current={p.href === activa ? "page" : undefined}
          className={`-mb-px border-b-2 px-1 py-2 text-sm font-medium ${
            p.href === activa ? "text-slate-900" : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
          style={p.href === activa ? { borderColor: "var(--primary)" } : undefined}
        >
          {p.nombre}
        </Link>
      ))}
    </nav>
  );
}
