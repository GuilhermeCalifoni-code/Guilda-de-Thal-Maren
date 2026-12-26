import type { ReactNode } from "react";
import { Link } from "react-router";
import "../../styles/lanterna/guide.css";
import type { Profile } from "../../app/roles";
import { SupportLink } from "../../components/ui/SupportLink";
import { PLANS } from "../../lib/account";
import { plural } from "../../lib/format";
import { useCancelHours, useFeature, useLevelSupport } from "../../lib/queries";
import { difficulty, peg } from "../../lib/rules";
const price = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});
const topics = [
  ["planos", "Planos e créditos"],
  ["ficha", "Personagem e ficha pronta"],
  ["reserva", "Reserva e prazo"],
  ["fila", "Lista de espera"],
  ["presenca", "Presença e recompensa"],
  ["niveis", "PEG e níveis"],
  ["mercado", "Devolução de compra"],
  ["ajuda", "Falar com a administração"],
] as const;
function Topic({
  id,
  children,
}: {
  id: (typeof topics)[number][0];
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={"guide-" + id} className="ln-guide-topic">
      <h2 id={"guide-" + id}>{topics.find(([key]) => key === id)![1]}</h2>
      {children}
    </section>
  );
}
export default function HowItWorksScreen({
  uid,
  profile,
}: {
  uid: string;
  profile: Profile;
}) {
  const scope = { uid, role: profile.role },
    hours = useCancelHours(scope),
    lateWithdraw = useFeature(scope, "late_withdraw"),
    noOverlap = useFeature(scope, "no_overlap"),
    reschedule = useFeature(scope, "reschedule"),
    refund = useFeature(scope, "purchase_refund"),
    support = useFeature(scope, "support"),
    // Nível da sessão e ficha pronta chegaram juntos no servidor.
    levels = useLevelSupport(true).data === true;
  const shown = topics.filter(
    ([id]) => (id !== "mercado" || refund) && (id !== "ajuda" || support),
  );
  return (
    <section className="ln-r2 ln-guide">
      <header className="ln-r2-pagehead">
        <div>
          <h1>Como funciona</h1>
          <p>Do plano à recompensa, o caminho de quem joga na Guilda.</p>
        </div>
      </header>
      <nav aria-label="Assuntos" className="ln-guide-index">
        {shown.map(([id, title]) => (
          <a key={id} href={"#" + id}>
            {title}
          </a>
        ))}
      </nav>
      <Topic id="planos">
        <p>
          Cada contrato é uma sessão única com um mestre, e reservar um lugar
          usa 1 crédito. O seu plano diz quantos créditos você recebe por mês.
        </p>
        <dl className="ln-guide-list">
          {Object.values(PLANS).map((plan) => (
            <div key={plan.name}>
              <dt>{plan.name}</dt>
              <dd>
                {plan.credits === null
                  ? "Créditos ilimitados"
                  : plan.credits +
                    " " +
                    plural(plan.credits, "crédito", "créditos")}{" "}
                por mês · {price.format(plan.price)}
              </dd>
            </div>
          ))}
        </dl>
        <ul>
          <li>
            O saldo se renova sozinho no dia 1º, com a assinatura ativa. O que
            sobrou do mês anterior não se acumula.
          </li>
          <li>
            Se você trocar de plano depois de receber os créditos do mês, a nova
            quantidade vale no mês seguinte.
          </li>
          <li>
            Com a assinatura em atraso ou cancelada, você não faz reservas
            novas. As que já tem continuam valendo.
          </li>
        </ul>
        <p>
          <Link to="/perfil#assinatura">Ver o seu plano</Link>
        </p>
      </Topic>
      <Topic id="ficha">
        <p>
          Crie o personagem com o assistente ou preencha à mão. Todo personagem
          começa no nível 1.
        </p>
        <ul>
          {levels && (
            <li>
              Para reservar, a ficha precisa estar <strong>pronta</strong>: PV
              máximos e PV atuais preenchidos.
            </li>
          )}
          <li>
            Um mestre revisa a ficha e pode pedir ajustes. Você não precisa
            esperar a aprovação para reservar.
          </li>
        </ul>
        <p>
          <Link to="/personagens">Abrir seus personagens</Link>
        </p>
      </Topic>
      <Topic id="reserva">
        <ul>
          <li>
            {levels
              ? "Cada contrato tem um nível de sessão e aceita personagens de 1 nível abaixo até 1 acima. Alguns contratos antigos usam uma faixa de níveis."
              : "Cada contrato aceita uma faixa de níveis, escrita no mural."}
          </li>
          <li>
            Você pode cancelar até <strong>{hours} horas antes</strong> da
            sessão. O crédito volta se o cancelamento for no mesmo mês em que
            você reservou.
          </li>
          <li>
            {lateWithdraw
              ? "Depois do prazo, você ainda pode desistir antes de a sessão começar. A vaga é liberada, mas o crédito não volta."
              : "Depois do prazo, a reserva não pode mais ser desfeita."}
          </li>
          {reschedule && (
            <li>
              Se o mestre remarcar um contrato em que você já está, você recebe
              uma mensagem e pode cancelar até o início da sessão. O crédito
              gasto volta, mesmo o de um mês anterior.
            </li>
          )}
          {noOverlap && (
            <li>
              Ninguém fica em duas mesas no mesmo horário. Se a sessão choca com
              outra que você reservou ou mestra, o portal avisa e não deixa
              reservar. Uma que começa quando a outra termina não choca.
            </li>
          )}
          <li>Todos os horários do portal seguem o horário de Brasília.</li>
        </ul>
        <p>
          <Link to="/contratos">Ver os contratos</Link>
        </p>
      </Topic>
      <Topic id="fila">
        <p>
          Contrato lotado tem lista de espera, e entrar nela não usa crédito.
          Quando abre uma vaga, todos na lista recebem uma mensagem, e a vaga
          fica com quem reservar primeiro. A reserva não é feita sozinha.
        </p>
      </Topic>
      <Topic id="presenca">
        <ul>
          <li>
            Ao encerrar a sessão, o mestre marca quem esteve presente e dá PEG e
            ouro. Dá para estar presente e receber 0 PEG.
          </li>
          <li>
            Quem falta não recebe recompensa, e o crédito da reserva não volta.
          </li>
          <li>
            Marcaram falta por engano? Fale com a administração, que pode
            corrigir a presença. <SupportLink uid={uid} role={profile.role} />
          </li>
          <li>
            Se a sessão não aconteceu, a administração cancela o contrato, e o
            crédito gasto no mês volta.
          </li>
        </ul>
        <p>
          Suas presenças e recompensas ficam em Contratos, no filtro “Já
          joguei”.
        </p>
      </Topic>
      <Topic id="niveis">
        <p>
          PEG são os Pontos de Experiência da Guilda. Em cada sessão, o mestre
          dá de 0 até o valor da dificuldade do contrato:
        </p>
        <dl className="ln-guide-list">
          {difficulty.slice(1).map((name, i) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>até {i + 1} PEG</dd>
            </div>
          ))}
        </dl>
        <p>
          Os pontos somam e não são gastos ao subir. Ao alcançar o total, o
          botão de subir de nível aparece na ficha.
        </p>
        <ol className="ln-guide-levels" aria-label="PEG para cada nível">
          {peg.map((points, i) => (
            <li key={points}>
              <span>Nível {i + 1}</span>
              <strong>{points} PEG</strong>
            </li>
          ))}
        </ol>
      </Topic>
      {refund && (
        <Topic id="mercado">
          <p>
            Comprou por engano? Dá para devolver em até{" "}
            <strong>24 horas</strong>, se o personagem não teve sessão durante
            ou depois da compra. O ouro volta para a bolsa dele.
          </p>
          <p>
            <Link to="/mercado">Abrir o mercado</Link>
          </p>
        </Topic>
      )}
      {support && (
        <Topic id="ajuda">
          <p>
            Dúvida, problema ou pedido? Abra um chamado e acompanhe a resposta
            pelo portal. Só você e a administração leem seus chamados.
          </p>
          <p>
            <SupportLink uid={uid} role={profile.role} />
          </p>
        </Topic>
      )}
    </section>
  );
}
