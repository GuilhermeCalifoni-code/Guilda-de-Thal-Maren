import { Link } from "react-router";
import "../../styles/lanterna/wizard.css";
import { SrdCredits } from "./SrdCredits";
export function CreditsScreen() {
  return (
    <section className="ln-r2 ln-credits">
      <header className="ln-r2-pagehead">
        <div>
          <h1>Créditos</h1>
          <p>De onde vêm as regras usadas nas fichas da Guilda.</p>
        </div>
      </header>
      <h2>Regras de jogo</h2>
      <p>
        As raças, classes e características do assistente de personagem são
        compatíveis com a quinta edição.
      </p>
      <SrdCredits />
      <Link to="/personagens">Ver seus personagens</Link>
    </section>
  );
}
