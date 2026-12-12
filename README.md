# VM Veículos 3D

Modelo 3D interativo, no navegador, do edifício **VM Veículos**: loja no térreo, 3 pavimentos residenciais e área de lazer na cobertura. Funciona no computador (mouse e scroll) e no celular (toque).

**Ver online:** https://carignatogabriel.github.io/vm-veiculos-3d/

## O projeto

- **Terreno da matrícula nº 67.124** (17º Oficial de Registro de Imóveis de São Paulo, Rua Padre Sabóia de Medeiros): frente de **15,00 m** (rua da loja), lados de **25,07 m** (direito, pela matrícula) e **21,85 m** (esquerdo), fundos de **11,00 m** (entrada do condomínio) — **275,00 m²**. Com esses quatro lados e a área o quadrilátero é único (não é um trapézio regular), e o prédio acompanha a divisa.
- Térreo: loja de veículos (frente de 15 m) e hall do condomínio com escada em granito preto absoluto (fundos de 11 m).
- 3 andares com **4 apartamentos por andar** (12 no total), de ~30 a 40 m² úteis. As **sacadas ficam dentro do lote** (nunca sobre a calçada); com isso e com o terreno de 275 m², 6 apartamentos de 35 m² por andar não cabem.
- Cozinha junto à janela (parede do corredor), porcelanato polido nos apartamentos, corredores e sacadas.
- Acabamentos: fachadas em **granito preto absoluto e branco**, laterais e corredores em **tijolo à vista**.
- Cobertura: área de lazer com 3 churrasqueiras, pia e 3 banheiros, sob **telhado de zinco preto de uma água** (caimento para a rua da loja).
- Pé-direito de 3,00 m (com laje de 15 cm). Sem janelas nas laterais externas.

## Como usar

| Ação | Mouse | Celular |
|---|---|---|
| Girar | arrastar | 1 dedo |
| Zoom | scroll | pinça |
| Mover | botão direito | 2 dedos |
| Medidas de um ambiente | passar o mouse | tocar |

O painel tem as vistas **Loja 15 m**, **Entrada 11 m**, **3D**, **Planta** (corte a 1,30 m, como no Revit), **Terreno** (animação das dimensões) e **Caminhar**; a escolha de pavimento (térreo, 1º, 2º, 3º, cobertura); o corte por andar; e o modo **Dia/Noite**. O botão **Apresentação · 1 min** percorre o projeto sozinho; **Capa de revista 3D** mostra o prédio com o título atrás dele; **Cotar todas as paredes** coloca a medida de cada parede na planta.

Atalhos por URL: `?view=fachada|entrada|iso|planta|terreno`, `&floor=all|0..4`, `&night=1`, `&present=1`.

## Rodar localmente

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # gera a pasta dist/
```

Feito com [three.js](https://threejs.org) e [Vite](https://vitejs.dev). O prédio é gerado por código (`src/build.js`), então mudar uma medida refaz o modelo inteiro.

## Créditos e licenças

- **Carro:** Ferrari 458 Italia, de *vicent091036*, licença **CC-BY 4.0**, distribuído nos exemplos do three.js.
- **Texturas e céu (HDRI):** [Poly Haven](https://polyhaven.com), licença **CC0**.
- **three.js:** licença MIT. **Decodificador Draco:** Google, licença Apache 2.0.
- Os modelos de prédio, plantas e o código deste repositório são do autor do projeto.
