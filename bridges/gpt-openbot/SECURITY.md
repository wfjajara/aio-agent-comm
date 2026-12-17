# Política de Segurança

## Reportando uma vulnerabilidade

Este repositório é público e mantido por um único owner. Para reportar uma vulnerabilidade, **não abra uma issue pública**. Use o canal privado do GitHub (Private Vulnerability Reporting, habilitado em 2026-12-13):

- <https://github.com/wfjajara/gpt-openbot-bridge/security/advisories/new>

Inclua descrição, impacto, passos para reproduzir e, se houver, logs ou prova de conceito. **Nunca envie segredos reais** (tokens, URLs de webhook com credencial, chaves) — use valores fictícios/redigidos; se um segredo real foi exposto, diga apenas o nome da variável e onde foi visto, sem colar o valor.

### Tempo de resposta esperado (SLA)

- **Confirmação de recebimento:** melhor esforço em até 7 dias corridos.
- **Triagem inicial** (reproduzível/sim/não, severidade): melhor esforço em até 14 dias corridos.
- **Correção:** conforme a severidade; vulnerabilidades confirmadas são corrigidas na branch padrão (HEAD) e divulgadas via GitHub Security Advisory após o patch.

Este é um projeto mantido por um único mantenedor, sem equipe de plantão — os prazos acima são metas de melhor esforço, não garantia contratual. Se não houver resposta no prazo de confirmação, abra uma issue pública **sem detalhes técnicos** apenas informando que um reporte privado foi enviado e pedindo contato.

## Versões suportadas

| Versão | Suporte |
|---|---|
| branch padrão (HEAD) | ✅ correções de segurança |
| releases antigas | ❌ |

## Escopo de interesse

- exposição de segredos em código/workflows/artefatos;
- abuso de tokens de Actions;
- bypass de autenticação/autorização ou execução remota de código via entradas não confiáveis.
