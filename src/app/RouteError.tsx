/** Rede de segurança do roteador: não depende de sessão, dados nem do Layout. */
export function RouteError() {
  return (
    <main className="ln-login">
      <section className="ln-login-form" aria-label="Erro no portal">
        <img
          className="ln-login-crest"
          src="/assets/guild-mark.webp"
          alt="Guilda de Thal’Maren"
          width="200"
        />
        <div className="ln-login-content" role="alert">
          <header>
            <h1>A lanterna se apagou.</h1>
            <p>
              Algo deu errado ao abrir esta página. Recarregue para voltar à
              Guilda; se continuar, avise a administração.
            </p>
          </header>
          <button
            type="button"
            className="primary"
            onClick={() => window.location.reload()}
          >
            Recarregar
          </button>
        </div>
      </section>
      <div className="ln-login-painting" aria-hidden="true" />
    </main>
  );
}
