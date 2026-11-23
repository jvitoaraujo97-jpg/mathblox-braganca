import * as THREE from 'three';
import { JerseyId } from '../types/game';

export interface JerseyTextures {
  frontMap: THREE.CanvasTexture;
  backMap: THREE.CanvasTexture;
  sleeveColor: string;
  shortsColor: string;
}

const jerseyCache = new Map<string, JerseyTextures>();

function drawGeometricCrest(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  primary: string,
  secondary: string,
  accent: string
) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - 24, cy - 26);
  ctx.lineTo(cx + 24, cy - 26);
  ctx.lineTo(cx + 24, cy + 4);
  ctx.lineTo(cx, cy + 28);
  ctx.lineTo(cx - 24, cy + 4);
  ctx.closePath();
  ctx.fillStyle = primary;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = accent;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy - 4, 10, 0, Math.PI * 2);
  ctx.fillStyle = secondary;
  ctx.fill();
  ctx.restore();
}

function drawBackNumber10(ctx: CanvasRenderingContext2D, numberColor: string, outlineColor: string) {
  ctx.save();
  ctx.font = '900 120px Outfit, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 8;
  ctx.strokeStyle = outlineColor;
  ctx.strokeText('10', 128, 138);
  ctx.fillStyle = numberColor;
  ctx.fillText('10', 128, 138);
  ctx.restore();
}

function drawCollar(ctx: CanvasRenderingContext2D, collarColor: string, vNeck = false) {
  ctx.save();
  ctx.fillStyle = collarColor;
  if (vNeck) {
    ctx.beginPath();
    ctx.moveTo(86, 0);
    ctx.lineTo(170, 0);
    ctx.lineTo(128, 42);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(128, 4, 38, 0, Math.PI);
    ctx.fill();
  }
  ctx.restore();
}

export function buildJerseyTextures(jerseyId: JerseyId | string): JerseyTextures {
  const cached = jerseyCache.get(jerseyId);
  if (cached) return cached;

  const frontCanvas = document.createElement('canvas');
  frontCanvas.width = 256;
  frontCanvas.height = 256;
  const fCtx = frontCanvas.getContext('2d')!;

  const backCanvas = document.createElement('canvas');
  backCanvas.width = 256;
  backCanvas.height = 256;
  const bCtx = backCanvas.getContext('2d')!;

  let sleeveColor = '#FFFFFF';
  let shortsColor = '#111827';
  let numColor = '#111827';
  let numOutline = '#FFFFFF';

  const paintBothBase = (color: string) => {
    fCtx.fillStyle = color;
    fCtx.fillRect(0, 0, 256, 256);
    bCtx.fillStyle = color;
    bCtx.fillRect(0, 0, 256, 256);
  };

  switch (jerseyId as JerseyId) {
    case 'remo': {
      // Clube do Remo: Azul-marinho profundo (#0F172A / #1E3A8A) com gola e punhos brancos, detalhes dourados e calção azul-marinho
      paintBothBase('#0F172A');
      sleeveColor = '#1E3A8A';
      shortsColor = '#0F172A';
      numColor = '#FACC15';
      numOutline = '#FFFFFF';
      // Faixas sutis azul royal e frisos dourados + punhos brancos
      fCtx.fillStyle = '#1E3A8A';
      fCtx.fillRect(0, 56, 256, 36);
      fCtx.fillRect(0, 136, 256, 36);
      fCtx.strokeStyle = '#FACC15';
      fCtx.lineWidth = 6;
      fCtx.strokeRect(4, 4, 248, 248);
      drawCollar(fCtx, '#FFFFFF', true);
      drawGeometricCrest(fCtx, 180, 74, '#0F172A', '#FFFFFF', '#FACC15');
      break;
    }
    case 'paysandu': {
      // Paysandu: Listras verticais em azul celeste (#38BDF8) e branco (#FFFFFF), gola polo branca e calção azul celeste
      sleeveColor = '#38BDF8';
      shortsColor = '#0284C7';
      numColor = '#1E3A8A';
      numOutline = '#FFFFFF';
      const cols = ['#38BDF8', '#FFFFFF', '#38BDF8', '#FFFFFF', '#38BDF8', '#FFFFFF', '#38BDF8'];
      const w = 256 / cols.length;
      cols.forEach((c, idx) => {
        fCtx.fillStyle = c;
        fCtx.fillRect(idx * w, 0, w + 1, 256);
        bCtx.fillStyle = c;
        bCtx.fillRect(idx * w, 0, w + 1, 256);
      });
      drawCollar(fCtx, '#FFFFFF', true);
      drawGeometricCrest(fCtx, 180, 74, '#38BDF8', '#FFFFFF', '#1E3A8A');
      break;
    }
    case 'bragantino_pa': {
      // Bragantino-PA (Tubarão do Caeté): Listras verticais em vermelho vibrante (#DC2626) e branco (#FFFFFF), detalhes em azul-marinho e calção branco
      sleeveColor = '#DC2626';
      shortsColor = '#FFFFFF';
      numColor = '#1E3A8A';
      numOutline = '#FFFFFF';
      const cols = ['#DC2626', '#FFFFFF', '#DC2626', '#FFFFFF', '#DC2626', '#FFFFFF', '#DC2626'];
      const w = 256 / cols.length;
      cols.forEach((c, idx) => {
        fCtx.fillStyle = c;
        fCtx.fillRect(idx * w, 0, w + 1, 256);
        bCtx.fillStyle = c;
        bCtx.fillRect(idx * w, 0, w + 1, 256);
      });
      // Friso azul-marinho no peito e gola azul-marinho
      fCtx.fillStyle = '#1E3A8A';
      fCtx.fillRect(0, 0, 256, 16);
      drawCollar(fCtx, '#1E3A8A', true);
      drawGeometricCrest(fCtx, 180, 74, '#DC2626', '#1E3A8A', '#FFFFFF');
      break;
    }
    case 'corinthians': {
      // Branca com mangas pretas, gola preta e detalhes dourados
      paintBothBase('#F8FAFC');
      sleeveColor = '#111827';
      shortsColor = '#111827';
      numColor = '#111827';
      numOutline = '#D97706';
      // Pinstripes sutis e detalhes dourados nos ombros
      fCtx.strokeStyle = '#D97706';
      fCtx.lineWidth = 6;
      fCtx.strokeRect(3, 3, 250, 250);
      drawCollar(fCtx, '#111827', true);
      drawGeometricCrest(fCtx, 180, 74, '#111827', '#F8FAFC', '#D97706');
      break;
    }
    case 'flamengo': {
      // Listras horizontais largas rubro-negras + calção branco
      sleeveColor = '#111827';
      shortsColor = '#F8FAFC';
      numColor = '#F8FAFC';
      numOutline = '#111827';
      const stripeH = 42;
      for (let i = 0; i < 7; i++) {
        const col = i % 2 === 0 ? '#DC2626' : '#111827';
        fCtx.fillStyle = col;
        fCtx.fillRect(0, i * stripeH, 256, stripeH);
        bCtx.fillStyle = col;
        bCtx.fillRect(0, i * stripeH, 256, stripeH);
      }
      drawCollar(fCtx, '#111827', true);
      drawGeometricCrest(fCtx, 180, 74, '#DC2626', '#111827', '#F8FAFC');
      break;
    }
    case 'palmeiras': {
      // Verde esmeralda com gola e punhos brancos + calção branco
      paintBothBase('#047857');
      sleeveColor = '#047857';
      shortsColor = '#F8FAFC';
      numColor = '#F8FAFC';
      numOutline = '#064E3B';
      // Geometric subtle pattern
      fCtx.fillStyle = 'rgba(255,255,255,0.06)';
      fCtx.fillRect(0, 60, 256, 30);
      fCtx.fillRect(0, 140, 256, 30);
      drawCollar(fCtx, '#F8FAFC', false);
      drawGeometricCrest(fCtx, 180, 74, '#047857', '#F8FAFC', '#F8FAFC');
      break;
    }
    case 'sao_paulo': {
      // Branca com duas faixas horizontais vermelha e preta no peito
      paintBothBase('#F8FAFC');
      sleeveColor = '#F8FAFC';
      shortsColor = '#F8FAFC';
      numColor = '#DC2626';
      numOutline = '#111827';
      // Faixas tricolores no peito
      fCtx.fillStyle = '#DC2626';
      fCtx.fillRect(0, 82, 256, 26);
      fCtx.fillStyle = '#FFFFFF';
      fCtx.fillRect(0, 108, 256, 10);
      fCtx.fillStyle = '#111827';
      fCtx.fillRect(0, 118, 256, 26);
      drawCollar(fCtx, '#DC2626', true);
      drawGeometricCrest(fCtx, 128, 114, '#111827', '#DC2626', '#F8FAFC');
      break;
    }
    case 'santos': {
      // Branca clássica com gola polo e detalhes pretos
      paintBothBase('#FFFFFF');
      sleeveColor = '#FFFFFF';
      shortsColor = '#FFFFFF';
      numColor = '#111827';
      numOutline = '#94A3B8';
      drawCollar(fCtx, '#111827', true);
      // Detalhe lateral preto
      fCtx.fillStyle = '#111827';
      fCtx.fillRect(0, 0, 14, 256);
      fCtx.fillRect(242, 0, 14, 256);
      drawGeometricCrest(fCtx, 180, 74, '#111827', '#FFFFFF', '#FACC15');
      break;
    }
    case 'vasco': {
      // Preta com faixa diagonal branca + detalhe vermelho no peito
      paintBothBase('#111827');
      sleeveColor = '#111827';
      shortsColor = '#111827';
      numColor = '#F8FAFC';
      numOutline = '#DC2626';
      // Faixa diagonal branca
      fCtx.save();
      fCtx.strokeStyle = '#F8FAFC';
      fCtx.lineWidth = 48;
      fCtx.beginPath();
      fCtx.moveTo(235, 10);
      fCtx.lineTo(20, 245);
      fCtx.stroke();
      fCtx.restore();
      // Cruz de malta geométrica vermelha no peito
      fCtx.fillStyle = '#DC2626';
      fCtx.fillRect(168, 56, 28, 28);
      drawCollar(fCtx, '#F8FAFC', true);
      break;
    }
    case 'fluminense': {
      // Listras verticais grená, verde e branco
      sleeveColor = '#7F1D1D';
      shortsColor = '#F8FAFC';
      numColor = '#F8FAFC';
      numOutline = '#111827';
      const cols = ['#7F1D1D', '#F8FAFC', '#065F46', '#F8FAFC', '#7F1D1D', '#F8FAFC', '#065F46'];
      const w = 256 / cols.length;
      cols.forEach((c, idx) => {
        fCtx.fillStyle = c;
        fCtx.fillRect(idx * w, 0, w + 1, 256);
        bCtx.fillStyle = c;
        bCtx.fillRect(idx * w, 0, w + 1, 256);
      });
      drawCollar(fCtx, '#F8FAFC', true);
      drawGeometricCrest(fCtx, 180, 74, '#7F1D1D', '#065F46', '#F8FAFC');
      break;
    }
    case 'botafogo': {
      // Listras verticais alvinegras + calção preto
      sleeveColor = '#111827';
      shortsColor = '#111827';
      numColor = '#FACC15';
      numOutline = '#111827';
      const cols = ['#111827', '#F8FAFC', '#111827', '#F8FAFC', '#111827', '#F8FAFC', '#111827'];
      const w = 256 / cols.length;
      cols.forEach((c, idx) => {
        fCtx.fillStyle = c;
        fCtx.fillRect(idx * w, 0, w + 1, 256);
        bCtx.fillStyle = c;
        bCtx.fillRect(idx * w, 0, w + 1, 256);
      });
      drawCollar(fCtx, '#111827', false);
      drawGeometricCrest(fCtx, 180, 74, '#111827', '#F8FAFC', '#F8FAFC');
      break;
    }
    case 'gremio': {
      // Listras verticais azul celeste, preto e branco
      sleeveColor = '#0284C7';
      shortsColor = '#111827';
      numColor = '#F8FAFC';
      numOutline = '#111827';
      const cols = ['#0284C7', '#F8FAFC', '#111827', '#0284C7', '#111827', '#F8FAFC', '#0284C7'];
      const w = 256 / cols.length;
      cols.forEach((c, idx) => {
        fCtx.fillStyle = c;
        fCtx.fillRect(idx * w, 0, w + 1, 256);
        bCtx.fillStyle = c;
        bCtx.fillRect(idx * w, 0, w + 1, 256);
      });
      drawCollar(fCtx, '#F8FAFC', true);
      drawGeometricCrest(fCtx, 180, 74, '#0284C7', '#111827', '#F8FAFC');
      break;
    }
    case 'internacional': {
      // Vermelha vibrante com gola e punhos brancos
      paintBothBase('#DC2626');
      sleeveColor = '#DC2626';
      shortsColor = '#F8FAFC';
      numColor = '#F8FAFC';
      numOutline = '#7F1D1D';
      drawCollar(fCtx, '#F8FAFC', false);
      drawGeometricCrest(fCtx, 180, 74, '#DC2626', '#F8FAFC', '#F8FAFC');
      break;
    }
    case 'cruzeiro': {
      // Azul royal intenso com constelação de 5 estrelas brancas no peito
      paintBothBase('#1D4ED8');
      sleeveColor = '#1D4ED8';
      shortsColor = '#F8FAFC';
      numColor = '#F8FAFC';
      numOutline = '#1E3A8A';
      drawCollar(fCtx, '#F8FAFC', true);
      // 5 Estrelas do Cruzeiro do Sul no peito
      fCtx.fillStyle = '#FFFFFF';
      const stars = [
        [176, 54],
        [160, 72],
        [192, 70],
        [176, 92],
        [184, 80],
      ];
      for (const [sx, sy] of stars) {
        fCtx.beginPath();
        fCtx.arc(sx, sy, 5.5, 0, Math.PI * 2);
        fCtx.fill();
      }
      break;
    }
    case 'atletico_mg': {
      // Listras verticais alvinegras + detalhe dourado
      sleeveColor = '#111827';
      shortsColor = '#111827';
      numColor = '#FACC15';
      numOutline = '#111827';
      const cols = ['#111827', '#F8FAFC', '#111827', '#F8FAFC', '#111827'];
      const w = 256 / cols.length;
      cols.forEach((c, idx) => {
        fCtx.fillStyle = c;
        fCtx.fillRect(idx * w, 0, w + 1, 256);
        bCtx.fillStyle = c;
        bCtx.fillRect(idx * w, 0, w + 1, 256);
      });
      drawCollar(fCtx, '#FACC15', true);
      drawGeometricCrest(fCtx, 180, 74, '#111827', '#F8FAFC', '#FACC15');
      break;
    }
    case 'bahia': {
      // Branca com detalhes em azul e vermelho tricolor
      paintBothBase('#F8FAFC');
      sleeveColor = '#1D4ED8';
      shortsColor = '#1D4ED8';
      numColor = '#DC2626';
      numOutline = '#1D4ED8';
      fCtx.fillStyle = '#1D4ED8';
      fCtx.fillRect(0, 0, 256, 28);
      fCtx.fillStyle = '#DC2626';
      fCtx.fillRect(0, 28, 256, 14);
      drawCollar(fCtx, '#DC2626', true);
      drawGeometricCrest(fCtx, 180, 80, '#1D4ED8', '#DC2626', '#F8FAFC');
      break;
    }
    case 'fortaleza': {
      // Listras horizontais azul, vermelho e branco
      sleeveColor = '#1D4ED8';
      shortsColor = '#1D4ED8';
      numColor = '#F8FAFC';
      numOutline = '#111827';
      const rows = ['#1D4ED8', '#F8FAFC', '#DC2626', '#F8FAFC', '#1D4ED8', '#F8FAFC', '#DC2626'];
      const h = 256 / rows.length;
      rows.forEach((c, idx) => {
        fCtx.fillStyle = c;
        fCtx.fillRect(0, idx * h, 256, h + 1);
        bCtx.fillStyle = c;
        bCtx.fillRect(0, idx * h, 256, h + 1);
      });
      drawCollar(fCtx, '#1D4ED8', true);
      drawGeometricCrest(fCtx, 180, 74, '#1D4ED8', '#DC2626', '#F8FAFC');
      break;
    }
    case 'athletico_pr': {
      // Preta com listras diagonais vermelhas
      paintBothBase('#111827');
      sleeveColor = '#111827';
      shortsColor = '#111827';
      numColor = '#F8FAFC';
      numOutline = '#DC2626';
      fCtx.save();
      fCtx.strokeStyle = '#DC2626';
      fCtx.lineWidth = 26;
      for (let k = -60; k < 260; k += 64) {
        fCtx.beginPath();
        fCtx.moveTo(k, 256);
        fCtx.lineTo(k + 160, 0);
        fCtx.stroke();
      }
      fCtx.restore();
      drawCollar(fCtx, '#DC2626', true);
      drawGeometricCrest(fCtx, 180, 74, '#DC2626', '#111827', '#F8FAFC');
      break;
    }
    case 'fantasia_marujo': {
      // Traje da Marujada de Bragança: branco elegante com faixa diagonal vermelha/azul e detalhes dourados
      paintBothBase('#F8FAFC');
      sleeveColor = '#F8FAFC';
      shortsColor = '#1E3A8A';
      fCtx.save();
      fCtx.strokeStyle = '#DC2626';
      fCtx.lineWidth = 34;
      fCtx.beginPath();
      fCtx.moveTo(225, 0);
      fCtx.lineTo(30, 256);
      fCtx.stroke();
      fCtx.strokeStyle = '#1D4ED8';
      fCtx.lineWidth = 14;
      fCtx.beginPath();
      fCtx.moveTo(240, 12);
      fCtx.lineTo(45, 260);
      fCtx.stroke();
      fCtx.restore();
      // Botões dourados e punhos festivos
      fCtx.fillStyle = '#FACC15';
      for (const by of [76, 126, 176]) {
        fCtx.beginPath();
        fCtx.arc(128, by, 8, 0, Math.PI * 2);
        fCtx.fill();
      }
      drawCollar(fCtx, '#DC2626', true);
      bCtx.fillStyle = '#DC2626';
      bCtx.fillRect(0, 212, 256, 22);
      bCtx.fillStyle = '#FACC15';
      bCtx.fillRect(0, 204, 256, 8);
      break;
    }
    case 'fantasia_pescador': {
      // Pescador do Caeté: camisa listrada azul-marinho e branco + colete utilitário cáqui com bolsos
      sleeveColor = '#1E3A8A';
      shortsColor = '#78350F';
      for (let i = 0; i < 8; i++) {
        const col = i % 2 === 0 ? '#1E3A8A' : '#F8FAFC';
        fCtx.fillStyle = col;
        fCtx.fillRect(0, i * 32, 256, 32);
        bCtx.fillStyle = col;
        bCtx.fillRect(0, i * 32, 256, 32);
      }
      // Colete utilitário marrom-areia
      fCtx.fillStyle = '#D97706';
      fCtx.fillRect(0, 0, 88, 256);
      fCtx.fillRect(168, 0, 88, 256);
      fCtx.fillStyle = '#92400E';
      fCtx.fillRect(16, 140, 56, 48);
      fCtx.fillRect(184, 140, 56, 48);
      bCtx.fillStyle = '#D97706';
      bCtx.fillRect(18, 0, 220, 256);
      break;
    }
    case 'fantasia_guara': {
      // Guardião do Guará: traje vermelho-escarlate com detalhes de penas douradas
      paintBothBase('#DC2626');
      sleeveColor = '#B91C1C';
      shortsColor = '#7F1D1D';
      fCtx.fillStyle = '#FACC15';
      for (let i = 0; i < 5; i++) {
        fCtx.beginPath();
        fCtx.moveTo(128, 70 + i * 24);
        fCtx.lineTo(128 - (65 - i * 8), 46 + i * 24);
        fCtx.lineTo(128 - (45 - i * 6), 86 + i * 24);
        fCtx.closePath();
        fCtx.fill();
        fCtx.beginPath();
        fCtx.moveTo(128, 70 + i * 24);
        fCtx.lineTo(128 + (65 - i * 8), 46 + i * 24);
        fCtx.lineTo(128 + (45 - i * 6), 86 + i * 24);
        fCtx.closePath();
        fCtx.fill();
      }
      drawCollar(fCtx, '#FACC15', true);
      bCtx.strokeStyle = '#FACC15';
      bCtx.lineWidth = 10;
      bCtx.beginPath();
      bCtx.moveTo(40, 50);
      bCtx.lineTo(128, 130);
      bCtx.lineTo(216, 50);
      bCtx.stroke();
      break;
    }
    case 'fantasia_astronauta': {
      // Traje Astronauta NASA: branco espacial com painel peitoral colorido e listras
      paintBothBase('#F8FAFC');
      sleeveColor = '#E2E8F0';
      shortsColor = '#F1F5F9';
      fCtx.fillStyle = '#1D4ED8';
      fCtx.fillRect(0, 198, 256, 20);
      fCtx.fillStyle = '#DC2626';
      fCtx.fillRect(0, 218, 256, 14);
      // Painel de controle peitoral
      fCtx.fillStyle = '#334155';
      fCtx.fillRect(68, 66, 120, 86);
      fCtx.fillStyle = '#38BDF8';
      fCtx.fillRect(82, 82, 42, 24);
      fCtx.fillStyle = '#22C55E';
      fCtx.fillRect(136, 82, 36, 12);
      fCtx.fillStyle = '#EF4444';
      fCtx.fillRect(136, 102, 16, 16);
      fCtx.fillStyle = '#FACC15';
      fCtx.fillRect(158, 102, 16, 16);
      bCtx.fillStyle = '#1D4ED8';
      bCtx.fillRect(58, 56, 140, 120);
      bCtx.fillStyle = '#F8FAFC';
      bCtx.font = '900 34px sans-serif';
      bCtx.textAlign = 'center';
      bCtx.fillText('NASA', 128, 126);
      break;
    }
    case 'fantasia_ninja': {
      // Ninja das Sombras: preto grafite com faixas vermelhas cruzadas e cinto
      paintBothBase('#111827');
      sleeveColor = '#0F172A';
      shortsColor = '#090D16';
      fCtx.strokeStyle = '#DC2626';
      fCtx.lineWidth = 22;
      fCtx.beginPath();
      fCtx.moveTo(20, 10);
      fCtx.lineTo(236, 220);
      fCtx.moveTo(236, 10);
      fCtx.lineTo(20, 220);
      fCtx.stroke();
      fCtx.fillStyle = '#B91C1C';
      fCtx.fillRect(0, 204, 256, 28);
      bCtx.strokeStyle = '#DC2626';
      bCtx.lineWidth = 18;
      bCtx.beginPath();
      bCtx.moveTo(30, 20);
      bCtx.lineTo(226, 210);
      bCtx.moveTo(226, 20);
      bCtx.lineTo(30, 210);
      bCtx.stroke();
      break;
    }
    case 'fantasia_piloto_grau': {
      // Jaqueta Motociclista Racing: preto/laranja/branco com faixas esportivas
      paintBothBase('#0F172A');
      sleeveColor = '#F97316';
      shortsColor = '#1E293B';
      fCtx.fillStyle = '#F97316';
      fCtx.fillRect(0, 66, 256, 44);
      fCtx.fillStyle = '#FFFFFF';
      fCtx.fillRect(0, 110, 256, 18);
      // Zíper metálico central
      fCtx.fillStyle = '#E2E8F0';
      fCtx.fillRect(122, 0, 12, 256);
      bCtx.fillStyle = '#F97316';
      bCtx.fillRect(0, 66, 256, 50);
      bCtx.fillStyle = '#FFFFFF';
      bCtx.font = '900 34px sans-serif';
      bCtx.textAlign = 'center';
      bCtx.fillText('GRAU PRO', 128, 102);
      break;
    }
    case 'fantasia_cavaleiro': {
      // Armadura Cavaleiro Dourado: placas metálicas douradas e emblema real
      paintBothBase('#CA8A04');
      sleeveColor = '#EAB308';
      shortsColor = '#854D0E';
      fCtx.fillStyle = '#FACC15';
      fCtx.fillRect(16, 18, 224, 108);
      fCtx.fillRect(28, 138, 200, 96);
      fCtx.strokeStyle = '#713F12';
      fCtx.lineWidth = 8;
      fCtx.strokeRect(16, 18, 224, 108);
      fCtx.strokeRect(28, 138, 200, 96);
      drawGeometricCrest(fCtx, 128, 76, '#1D4ED8', '#FACC15', '#FFFFFF');
      bCtx.strokeStyle = '#FEF08A';
      bCtx.lineWidth = 8;
      bCtx.strokeRect(22, 22, 212, 212);
      break;
    }
    case 'fantasia_pirata': {
      // Capitão Pirata: casaco bordô com botões dourados e cinto com fivela
      paintBothBase('#7F1D1D');
      sleeveColor = '#991B1B';
      shortsColor = '#1E293B';
      // Camisa branca por baixo do casaco aberto
      fCtx.fillStyle = '#F8FAFC';
      fCtx.fillRect(92, 0, 72, 200);
      fCtx.fillStyle = '#FACC15';
      for (const by of [54, 100, 146]) {
        fCtx.beginPath();
        fCtx.arc(70, by, 9, 0, Math.PI * 2);
        fCtx.arc(186, by, 9, 0, Math.PI * 2);
        fCtx.fill();
      }
      // Cinto preto + fivela dourada
      fCtx.fillStyle = '#0F172A';
      fCtx.fillRect(0, 192, 256, 36);
      fCtx.strokeStyle = '#FACC15';
      fCtx.lineWidth = 8;
      fCtx.strokeRect(102, 196, 52, 28);
      bCtx.fillStyle = '#0F172A';
      bCtx.fillRect(0, 192, 256, 36);
      break;
    }
    case 'fantasia_heroi': {
      // Super-Herói MathBlox: azul elétrico com raio amarelo no peito
      paintBothBase('#2563EB');
      sleeveColor = '#1D4ED8';
      shortsColor = '#DC2626';
      fCtx.fillStyle = '#FACC15';
      fCtx.beginPath();
      fCtx.moveTo(148, 42);
      fCtx.lineTo(90, 132);
      fCtx.lineTo(132, 132);
      fCtx.lineTo(106, 214);
      fCtx.lineTo(170, 118);
      fCtx.lineTo(128, 118);
      fCtx.closePath();
      fCtx.fill();
      fCtx.fillStyle = '#DC2626';
      fCtx.fillRect(0, 216, 256, 22);
      bCtx.fillStyle = '#FACC15';
      bCtx.beginPath();
      bCtx.arc(128, 128, 46, 0, Math.PI * 2);
      bCtx.fill();
      break;
    }
    case 'fantasia_cyber': {
      // Robô Cyber Neon: cinza-escuro metálico com circuitos ciano brilhantes
      paintBothBase('#1E293B');
      sleeveColor = '#0F172A';
      shortsColor = '#0F172A';
      fCtx.strokeStyle = '#00F5D4';
      fCtx.lineWidth = 8;
      fCtx.strokeRect(26, 26, 204, 204);
      fCtx.beginPath();
      fCtx.arc(128, 110, 34, 0, Math.PI * 2);
      fCtx.stroke();
      fCtx.fillStyle = '#38BDF8';
      fCtx.beginPath();
      fCtx.arc(128, 110, 16, 0, Math.PI * 2);
      fCtx.fill();
      bCtx.strokeStyle = '#00F5D4';
      bCtx.lineWidth = 8;
      bCtx.beginPath();
      bCtx.moveTo(40, 40);
      bCtx.lineTo(128, 128);
      bCtx.lineTo(216, 40);
      bCtx.moveTo(128, 128);
      bCtx.lineTo(128, 225);
      bCtx.stroke();
      break;
    }
    case 'fantasia_skatista': {
      // Moletom Street Urban: roxo/preto urbano descolado com capuz e bolsos
      paintBothBase('#581C87');
      sleeveColor = '#111827';
      shortsColor = '#1E293B';
      fCtx.fillStyle = '#A855F7';
      fCtx.beginPath();
      fCtx.arc(64, 70, 55, 0, Math.PI * 2);
      fCtx.arc(198, 155, 62, 0, Math.PI * 2);
      fCtx.fill();
      fCtx.fillStyle = '#0F172A';
      fCtx.fillRect(54, 168, 148, 62);
      // Cordões brancos do moletom
      fCtx.fillStyle = '#F8FAFC';
      fCtx.fillRect(104, 12, 8, 86);
      fCtx.fillRect(144, 12, 8, 86);
      bCtx.fillStyle = '#F43F5E';
      bCtx.font = '900 40px sans-serif';
      bCtx.textAlign = 'center';
      bCtx.fillText('STREET', 128, 134);
      break;
    }
    case 'fantasia_medico': {
      // Cientista / Jaleco Lab: jaleco branco com crachá, gravata azul e bolso de canetas
      paintBothBase('#FFFFFF');
      sleeveColor = '#F8FAFC';
      shortsColor = '#334155';
      // Gola aberta + camisa azul clara por baixo
      fCtx.fillStyle = '#38BDF8';
      fCtx.beginPath();
      fCtx.moveTo(94, 0);
      fCtx.lineTo(162, 0);
      fCtx.lineTo(128, 108);
      fCtx.closePath();
      fCtx.fill();
      // Bolso com canetas coloridas + crachá
      fCtx.strokeStyle = '#94A3B8';
      fCtx.lineWidth = 4;
      fCtx.strokeRect(162, 82, 54, 54);
      fCtx.fillStyle = '#2563EB';
      fCtx.fillRect(172, 62, 8, 22);
      fCtx.fillStyle = '#EF4444';
      fCtx.fillRect(186, 66, 8, 18);
      fCtx.fillStyle = '#10B981';
      fCtx.fillRect(42, 86, 46, 32);
      bCtx.fillStyle = '#CBD5E1';
      bCtx.fillRect(40, 170, 176, 18);
      break;
    }
    case 'bragantino':
    default: {
      // RB Bragantino: Branca com detalhes geométricos vermelhos e cinza
      paintBothBase('#F8FAFC');
      sleeveColor = '#DC2626';
      shortsColor = '#DC2626';
      numColor = '#DC2626';
      numOutline = '#111827';
      // Polígonos geométricos cinza e vermelho no peito
      fCtx.fillStyle = '#E2E8F0';
      fCtx.beginPath();
      fCtx.moveTo(0, 70);
      fCtx.lineTo(140, 120);
      fCtx.lineTo(0, 180);
      fCtx.closePath();
      fCtx.fill();
      fCtx.fillStyle = '#DC2626';
      fCtx.fillRect(48, 105, 160, 28);
      drawCollar(fCtx, '#DC2626', true);
      drawGeometricCrest(fCtx, 180, 68, '#DC2626', '#FACC15', '#111827');
      break;
    }
  }

  // Draw number 10 on the back canvas ONLY for soccer team jerseys (not costumes)
  if (!String(jerseyId).startsWith('fantasia_')) {
    drawBackNumber10(bCtx, numColor, numOutline);
  }

  const frontMap = new THREE.CanvasTexture(frontCanvas);
  frontMap.colorSpace = THREE.SRGBColorSpace;
  frontMap.needsUpdate = true;

  const backMap = new THREE.CanvasTexture(backCanvas);
  backMap.colorSpace = THREE.SRGBColorSpace;
  backMap.needsUpdate = true;

  const result: JerseyTextures = {
    frontMap,
    backMap,
    sleeveColor,
    shortsColor,
  };
  jerseyCache.set(jerseyId, result);
  return result;
}

export interface JerseyClubConfig {
  id: JerseyId;
  clubName: string;
  shortTag: string;
  primary: string;
  secondary: string;
  numberColor: string;
}

const JERSEY_CLUB_CONFIGS: Record<JerseyId, JerseyClubConfig> = {
  remo: {
    id: 'remo',
    clubName: 'Clube do Remo',
    shortTag: 'REM',
    primary: '#0f172a',
    secondary: '#1e3a8a',
    numberColor: '#facc15',
  },
  paysandu: {
    id: 'paysandu',
    clubName: 'Paysandu',
    shortTag: 'PAY',
    primary: '#38bdf8',
    secondary: '#ffffff',
    numberColor: '#1e3a8a',
  },
  bragantino_pa: {
    id: 'bragantino_pa',
    clubName: 'Bragantino-PA',
    shortTag: 'BRA-PA',
    primary: '#dc2626',
    secondary: '#1e3a8a',
    numberColor: '#ffffff',
  },
  corinthians: {
    id: 'corinthians',
    clubName: 'Corinthians',
    shortTag: 'COR',
    primary: '#f8fafc',
    secondary: '#111827',
    numberColor: '#111827',
  },
  flamengo: {
    id: 'flamengo',
    clubName: 'Flamengo',
    shortTag: 'FLA',
    primary: '#dc2626',
    secondary: '#111827',
    numberColor: '#ffffff',
  },
  palmeiras: {
    id: 'palmeiras',
    clubName: 'Palmeiras',
    shortTag: 'PAL',
    primary: '#047857',
    secondary: '#ffffff',
    numberColor: '#ffffff',
  },
  sao_paulo: {
    id: 'sao_paulo',
    clubName: 'São Paulo',
    shortTag: 'SAO',
    primary: '#ffffff',
    secondary: '#dc2626',
    numberColor: '#dc2626',
  },
  santos: {
    id: 'santos',
    clubName: 'Santos',
    shortTag: 'SAN',
    primary: '#ffffff',
    secondary: '#111827',
    numberColor: '#111827',
  },
  vasco: {
    id: 'vasco',
    clubName: 'Vasco da Gama',
    shortTag: 'VAS',
    primary: '#111827',
    secondary: '#ffffff',
    numberColor: '#ffffff',
  },
  fluminense: {
    id: 'fluminense',
    clubName: 'Fluminense',
    shortTag: 'FLU',
    primary: '#7f1d1d',
    secondary: '#065f46',
    numberColor: '#ffffff',
  },
  botafogo: {
    id: 'botafogo',
    clubName: 'Botafogo',
    shortTag: 'BOT',
    primary: '#111827',
    secondary: '#ffffff',
    numberColor: '#facc15',
  },
  gremio: {
    id: 'gremio',
    clubName: 'Grêmio',
    shortTag: 'GRE',
    primary: '#0284c7',
    secondary: '#111827',
    numberColor: '#ffffff',
  },
  internacional: {
    id: 'internacional',
    clubName: 'Internacional',
    shortTag: 'INT',
    primary: '#dc2626',
    secondary: '#ffffff',
    numberColor: '#ffffff',
  },
  cruzeiro: {
    id: 'cruzeiro',
    clubName: 'Cruzeiro',
    shortTag: 'CRU',
    primary: '#1d4ed8',
    secondary: '#ffffff',
    numberColor: '#ffffff',
  },
  atletico_mg: {
    id: 'atletico_mg',
    clubName: 'Atlético-MG',
    shortTag: 'CAM',
    primary: '#111827',
    secondary: '#facc15',
    numberColor: '#facc15',
  },
  bahia: {
    id: 'bahia',
    clubName: 'Bahia',
    shortTag: 'BAH',
    primary: '#1d4ed8',
    secondary: '#dc2626',
    numberColor: '#dc2626',
  },
  fortaleza: {
    id: 'fortaleza',
    clubName: 'Fortaleza',
    shortTag: 'FOR',
    primary: '#1d4ed8',
    secondary: '#dc2626',
    numberColor: '#ffffff',
  },
  athletico_pr: {
    id: 'athletico_pr',
    clubName: 'Athletico-PR',
    shortTag: 'CAP',
    primary: '#dc2626',
    secondary: '#111827',
    numberColor: '#ffffff',
  },
  bragantino: {
    id: 'bragantino',
    clubName: 'RB Bragantino',
    shortTag: 'RBB',
    primary: '#f8fafc',
    secondary: '#dc2626',
    numberColor: '#dc2626',
  },
  fantasia_marujo: {
    id: 'fantasia_marujo',
    clubName: 'Traje da Marujada',
    shortTag: 'MAR',
    primary: '#f8fafc',
    secondary: '#dc2626',
    numberColor: '#1d4ed8',
  },
  fantasia_pescador: {
    id: 'fantasia_pescador',
    clubName: 'Pescador do Caeté',
    shortTag: 'PES',
    primary: '#1e3a8a',
    secondary: '#d97706',
    numberColor: '#f8fafc',
  },
  fantasia_guara: {
    id: 'fantasia_guara',
    clubName: 'Guardião do Guará',
    shortTag: 'GUA',
    primary: '#dc2626',
    secondary: '#facc15',
    numberColor: '#facc15',
  },
  fantasia_astronauta: {
    id: 'fantasia_astronauta',
    clubName: 'Astronauta NASA',
    shortTag: 'NASA',
    primary: '#f8fafc',
    secondary: '#1d4ed8',
    numberColor: '#1d4ed8',
  },
  fantasia_ninja: {
    id: 'fantasia_ninja',
    clubName: 'Ninja das Sombras',
    shortTag: 'NIN',
    primary: '#111827',
    secondary: '#dc2626',
    numberColor: '#f8fafc',
  },
  fantasia_piloto_grau: {
    id: 'fantasia_piloto_grau',
    clubName: 'Jaqueta Racing',
    shortTag: 'GRAU',
    primary: '#0f172a',
    secondary: '#f97316',
    numberColor: '#ffffff',
  },
  fantasia_cavaleiro: {
    id: 'fantasia_cavaleiro',
    clubName: 'Cavaleiro Dourado',
    shortTag: 'CAV',
    primary: '#ca8a04',
    secondary: '#facc15',
    numberColor: '#ffffff',
  },
  fantasia_pirata: {
    id: 'fantasia_pirata',
    clubName: 'Capitão Pirata',
    shortTag: 'PIR',
    primary: '#7f1d1d',
    secondary: '#facc15',
    numberColor: '#facc15',
  },
  fantasia_heroi: {
    id: 'fantasia_heroi',
    clubName: 'Super-Herói',
    shortTag: 'HER',
    primary: '#2563eb',
    secondary: '#facc15',
    numberColor: '#facc15',
  },
  fantasia_cyber: {
    id: 'fantasia_cyber',
    clubName: 'Robô Cyber Neon',
    shortTag: 'CYB',
    primary: '#1e293b',
    secondary: '#00f5d4',
    numberColor: '#00f5d4',
  },
  fantasia_skatista: {
    id: 'fantasia_skatista',
    clubName: 'Moletom Street',
    shortTag: 'STR',
    primary: '#581c87',
    secondary: '#a855f7',
    numberColor: '#ffffff',
  },
  fantasia_medico: {
    id: 'fantasia_medico',
    clubName: 'Jaleco Cientista',
    shortTag: 'LAB',
    primary: '#ffffff',
    secondary: '#38bdf8',
    numberColor: '#0284c7',
  },
};

export function normalizeJerseyId(id?: string | null): JerseyId | null {
  if (!id) return null;
  const cleaned = id.replace(/^jersey_/, '') as JerseyId;
  return cleaned in JERSEY_CLUB_CONFIGS ? cleaned : null;
}

export function getJerseyConfig(id?: string | null): JerseyClubConfig | null {
  const norm = normalizeJerseyId(id);
  return norm ? JERSEY_CLUB_CONFIGS[norm] : null;
}

