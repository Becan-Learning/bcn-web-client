/* `moyasar-payment-form` 2.3.3 maps its `import` condition to a UMD file that has no types, and its own `moyasar.d.ts` refers to a global namespace it does not ship (`MoyasarJS`).
   The options this page passes are typed in `form-options.ts`; the module is only ever loaded by `payment-form.tsx`, which reads `default` (a bundler may hand over the class itself). */
declare module "moyasar-payment-form" {
  const Moyasar: { init(options: unknown): void; setAmount(amount: number): void };
  export default Moyasar;
}
