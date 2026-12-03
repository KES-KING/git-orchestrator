import { useEffect } from 'react';
import type { FileMark, IconFont } from '../src/file-icons';

export function useIconFonts(fonts: IconFont[], revision: number) {
  useEffect(() => {
    const faces: FontFace[] = [];
    for (const descriptor of fonts ?? []) {
      const source = descriptor.sources.map((url) => 'url(' + JSON.stringify(url) + ')').join(', ');
      const face = new FontFace(descriptor.family, source, {
        weight: descriptor.weight,
        style: descriptor.style,
      });
      document.fonts.add(face);
      faces.push(face);
    }
    return () => {
      for (const face of faces) document.fonts.delete(face);
    };
  }, [revision]);
}
export function FileIcon({ mark }: { mark?: FileMark }) {
  if (!mark) return null;
  if (mark.overlay)
    return (
      <span
        className="themed-file-icon layered"
        aria-hidden="true"
        style={{ backgroundImage: 'url(' + JSON.stringify(mark.image) + ')' }}
      >
        <span
          className="themed-file-icon masked"
          style={{ maskImage: 'url(' + JSON.stringify(mark.overlay) + ')' }}
        />
      </span>
    );
  if (mark.image)
    return mark.mask ? (
      <span
        aria-hidden="true"
        className="themed-file-icon masked"
        style={{ maskImage: 'url(' + JSON.stringify(mark.image) + ')' }}
      />
    ) : (
      <img className="themed-file-icon" src={mark.image} alt="" />
    );
  if (!mark.glyph) return null;
  return (
    <span
      className="themed-file-icon glyph"
      aria-hidden="true"
      style={{ fontFamily: mark.family, fontSize: mark.size, color: mark.color }}
    >
      {mark.glyph}
    </span>
  );
}
