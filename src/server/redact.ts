export function redactEmployee<T extends { baseSalary?: unknown; notes?: unknown; salaryPeriod?: unknown }>(e: T, can: (p: string) => boolean) {
  return { ...e, baseSalary: can("employees.salary_view") ? e.baseSalary : null, salaryPeriod: can("employees.salary_view") ? e.salaryPeriod : null, notes: can("employees.notes") ? e.notes : null };
}
