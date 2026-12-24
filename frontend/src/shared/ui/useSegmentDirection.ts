import { useState } from 'react';

export function useSegmentDirection(index: number) {
  const [motion, setMotion] = useState({
    index,
    direction: 'forward',
  });
  if (motion.index !== index) {
    setMotion({
      index,
      direction: index > motion.index ? 'forward' : 'backward',
    });
  }
  return motion.direction;
}
