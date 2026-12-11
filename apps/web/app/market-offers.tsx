'use client';

import { HelpCircle, ScrollText } from 'lucide-react';
import { SocketShape } from './enchantments-panel';
import { compareOfferOptions, seenWhen, sublimationOffer, type MarketInfo, type MarketOffer } from './market-scan-logic';
import { kamasText } from './set-forge-logic';

/** A socket row as the Mercadillo draws it, with the game's own icons. */
export function OfferSockets({ sockets, sublimation, compact = false, socketable = true }: { sockets: number[]; sublimation?: boolean; compact?: boolean; socketable?: boolean }) {
  const size = compact ? 14 : 16;
  return <span className={compact ? 'market-scan-sockets' : 'upgrade-offer-sockets'}>
    {sockets.length
      ? sockets.map((code, at) => <SocketShape key={at} color={Math.floor(code / 10)} size={size} full={code % 10 === 1} />)
      : compact || !socketable ? null : <span title="Sus ranuras aún no se han descubierto"><HelpCircle size={size - 2} aria-hidden="true" /> <em>sin descubrir</em></span>}
    {sublimation && <span role="img" aria-label="Sublimación detectada" title="Sublimación detectada en el Mercadillo">
      <ScrollText size={size} aria-hidden="true" />
    </span>}
  </span>;
}

/**
 * The offers read by the market scan for one piece, cheapest real cost first: price plus the
 * sockets still to open or recolour so it has the ones you want (`wanted`, empty = only price).
 */
export function OfferList({ offers, wanted, socketCost, limit = 3, comparePreparation = false }: {
  offers: MarketOffer[]; wanted: number[]; socketCost: number | null; limit?: number; comparePreparation?: boolean;
}) {
  if (!offers.length) return null;
  const { ranked, ready, cheapest, premium, perSocket } = compareOfferOptions(offers, wanted, socketCost);
  const visible = ranked.slice(0, limit);
  if (comparePreparation && premium > 0 && ready && cheapest) {
    // Always show both offers named in the price comparison.
    for (const offer of [ready, cheapest]) if (!visible.includes(offer)) visible.push(offer);
  }
  return <>
    <ul className="upgrade-offers" aria-label="Ofertas del mercado">
      {visible.map(offer => <li key={`${offer.kamas}-${offer.sockets.join()}-${Boolean(offer.sublimation)}`}>
        <OfferSockets sockets={offer.sockets} sublimation={offer.sublimation} socketable={wanted.length > 0} />
        <span>{kamasText(offer.kamas)}</span>
        <small>{!wanted.length ? '' : offer.missing === 0 ? 'tiene tus ranuras' : offer.unidentified
          ? `sin descubrir${socketCost === null ? ' · coste pendiente' : socketCost ? ` → ~${kamasText(offer.total)}` : ''}`
          : `faltan ${offer.missing}${socketCost === null ? ' · coste pendiente' : socketCost ? ` → ${kamasText(offer.total)}` : ''}`}{offer.shards ? ` · ${offer.shards} con engarce` : ''}</small>
      </li>)}
    </ul>
    {comparePreparation && premium > 0 && ready && cheapest && <small>{cheapest.unidentified
      ? `La oferta con tus ranuras cuesta ${kamasText(premium)} más que la sin descubrir (${kamasText(cheapest.kamas)}).`
      : `La oferta con tus ranuras cuesta ${kamasText(premium)} más${perSocket ? ` (~${kamasText(perSocket)}/ranura)` : ''}. Compensa si preparar la barata supera ese importe.`}</small>}
  </>;
}

/** «Mercado» block of a piece's sheet: cheapest price, when it was seen, and the offers. */
export function MarketBlock({ info, wanted, wantsSublimation = false }: { info?: MarketInfo; wanted: number[]; wantsSublimation?: boolean }) {
  if (!info) return <p className="market-block market-block-empty">Mercado: sin precio aún. Escanéalo en Libro › Escanear mercado.</p>;
  const sublimated = sublimationOffer(info.offers, wantsSublimation);
  return <div className="market-block">
    <p><strong>Mercado: {kamasText(info.kamas)}</strong> <small>visto {seenWhen(info.at)}{info.source === 'community' ? ` por ${info.installs === 1 ? '1 jugador' : `${info.installs} jugadores`} de tu servidor` : ''}{info.offers.length > 1 ? ` · ${info.offers.length} ofertas` : ''}</small></p>
    <OfferList offers={info.offers} wanted={wanted} socketCost={0} limit={4} />
    {sublimated && <p className="market-sublimation-hint"><ScrollText size={14} aria-hidden="true" /> Tu build lleva sublimación en esta pieza y hay una oferta que ya trae una ({kamasText(sublimated.kamas)}). Comprueba en el juego cuál es antes de comprar.</p>}
  </div>;
}
