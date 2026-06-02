// Per-icon imports for lucide-react v0.460 (next.js barrel optimizer workaround).
declare module 'lucide-react/dist/esm/icons/*' {
  import type { LucideProps } from 'lucide-react';
  import type { ForwardRefExoticComponent, RefAttributes } from 'react';
  const Icon: ForwardRefExoticComponent<LucideProps & RefAttributes<SVGSVGElement>>;
  export default Icon;
}
