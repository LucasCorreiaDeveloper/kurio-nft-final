/**
 * Portão de inicialização: requisições e a conexão em tempo real esperam a camada de dados (ex.: mocks do MSW no build
 * de demonstração) ficar pronta, mas a interface NÃO espera: ela renderiza na hora, com skeletons.
 */
let gate: Promise<unknown> = Promise.resolve()
export const setReadyGate = (p: Promise<unknown>) => { gate = p.catch(() => undefined) }
export const whenReady = () => gate
