export interface ClientBoundaryViolation {
  file: string;
  importChain: string;
  resolvedPath: string;
  reason: string;
}

export interface ClientBoundaryCheckResult {
  ok: boolean;
  checkedCount: number;
  violations: ClientBoundaryViolation[];
}

export function checkClientBoundaries(projectRoot: string): ClientBoundaryCheckResult;
