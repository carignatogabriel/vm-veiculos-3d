# Supremo Veículos · Residencial Supremo — modelo 3D

Modelo 3D interativo, no navegador, do edifício **VM Veículos**: loja no térreo, 3 pavimentos residenciais e área de lazer na cobertura. Funciona no computador (mouse e scroll) e no celular (toque).

**Ver online:** https://carignatogabriel.github.io/vm-veiculos-3d/

## O projeto

- **Terreno da matrícula nº 67.124** (lote 47, quadra 149, Rua Padre Sabóia de Medeiros, Vila Maria, São Paulo): **13,00 m** de frente, **25,07 m** (lado direito), **21,85 m** (lado esquerdo) e **11,00 m** aos fundos — **275,00 m²**. Entrada do condomínio no lado de 11 m (nível 0,00, recuo frontal de 1,00 m com medidores de água e energia); loja Supremo Veículos pela rua do lado de 13 m, na cota **-5,50** (desnível de 5,50 m).
- Loja (cota -5,50) sob o térreo do condomínio (cota 0,00); escada no lado de 13 m. Fachada de entrada em granito preto com cortina de vidro; fachada do lado de 13 m em granito preto. Placas SUPREMO VEÍCULOS (loja) e RESIDENCIAL SUPREMO (entrada).
- 3 andares com **6 apartamentos por andar** (18 no total), cada um com a **maior área útil que cabe** (≈ 29,4–29,5 m² úteis, largura ≥ 4 m). Corredor mínimo de **1,20 m**. Portas 0,72 × 2,10 m; janelas de cozinha e quarto 1,00 × 1,20 m; banheiros com maxim-ar 0,60 × 0,60 m. **Sacadas com 0,70 m**, paredes em gesso algodão egípcio e LED no teto. Forro de gesso branco rebaixado com LED.
- Cozinha junto à janela (parede do corredor), porcelanato polido nos apartamentos, corredores e sacadas.
- Acabamentos: fachadas da entrada (11 m) e do lado da loja (13 m) em **granito preto absoluto**; laterais e corredores em textura cinza claro; paredes das sacadas em gesso cor algodão egípcio; porcelanato polido nos pisos.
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
