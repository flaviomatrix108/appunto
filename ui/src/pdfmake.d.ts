// pdfmake non ha tipi propri: qui solo quello che usa l'app.

declare module "pdfmake/build/pdfmake" {
  const pdfMake: {
    addFontContainer(container: unknown): void;
    createPdf(doc: unknown): { getBuffer(): Promise<Uint8Array> };
  };
  export default pdfMake;
}

declare module "pdfmake/build/standard-fonts/*" {
  const container: unknown;
  export default container;
}
