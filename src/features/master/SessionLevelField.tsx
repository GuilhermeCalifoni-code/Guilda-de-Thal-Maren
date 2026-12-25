import { Select } from "../../components/portal";
import { bandNames, bands } from "../../lib/rules";
import { hasSessionLevel, levelRange } from "../../lib/sessionLevel";
import { useLevelSupport } from "../../lib/queries";
import type { Mission } from "../../lib/types";

/** Nível da sessão; enquanto o servidor não o grava, continua a faixa. */
export function SessionLevelField({
  missions,
  mission,
}: {
  missions: Mission[];
  /** Contrato em edição. */
  mission?: Mission;
}) {
  const empty = useLevelSupport(!missions.length);
  if (missions.length ? !missions.some(hasSessionLevel) : !empty.data)
    return (
      // A chave recria o campo quando os contratos chegam: sem ela, a faixa marcada
      // viraria um nível que ninguém escolheu.
      <label key="band">
        Faixa de nível
        <Select
          name="band"
          options={bands.map((b, i) => [
            String(b),
            bandNames[i] + " · " + b + "–" + (b + 3),
          ])}
          defaultValue={mission && String(mission.band)}
        />
      </label>
    );
  const banded = mission && mission.session_level == null;
  return (
    <label key="level">
      Nível da sessão
      <Select
        name="session_level"
        // Contrato antigo pode continuar com a faixa; contrato novo escolhe um nível.
        required={!banded}
        options={[
          [
            "",
            banded
              ? "Manter a faixa " + levelRange(mission).join(" a ")
              : "Escolha o nível",
          ],
          ...Array.from({ length: 20 }, (_, i): [string, string] => [
            String(i + 1),
            "Nível " +
              (i + 1) +
              " · aceita " +
              levelRange({ band: 1, session_level: i + 1 }).join(" a "),
          ]),
        ]}
        defaultValue={String(mission?.session_level ?? "")}
      />
    </label>
  );
}
