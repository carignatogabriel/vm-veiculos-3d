# VM Veículos 3D

Modelo 3D interativo, no navegador, do edifício **VM Veículos**: loja no térreo, 3 pavimentos residenciais e área de lazer na cobertura. Funciona no computador (mouse e scroll) e no celular (toque).

**Ver online:** https://carignatogabriel.github.io/vm-veiculos-3d/

## O projeto

- **Terreno** (medidas informadas pelo proprietário): **frente de 11,00 m** (entrada do condomínio, fachada em granito preto), **fundos de 13,00 m** (loja, parede em tijolo à vista) e laterais de **25,00 m** (≈ 300 m²).
- Térreo: loja de veículos (fundos de 13 m) e hall do condomínio com escada em granito preto absoluto (frente de 11 m).
- 3 andares com **6 apartamentos por andar** (18 no total), cada um com **35,00 m² úteis** (largura ≥ 4 m). **Sacadas com no máximo 0,70 m**, dentro do lote. Corredor de 1,50 m, paredes do corredor e laterais externas em textura cinza claro; forro de gesso (drywall) branco rebaixado com iluminação de LED nos corredores e apartamentos.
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
