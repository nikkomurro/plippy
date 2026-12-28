const IPV6_GROUPS = 8;
const NETWORK_GROUPS = 4;

/**
 * What to count an address under when limiting sign-ins. One IPv6 customer gets at least 2^64
 * addresses, so those are counted by their network, the first four groups.
 */
export function toNetwork(address: string): string {
  if (!address.includes(':')) return address;
  const [start = '', end] = address.split('::');
  const head = splitGroups(start);
  const tail = splitGroups(end ?? '');
  const zeros = Array<string>(Math.max(0, IPV6_GROUPS - head.length - tail.length)).fill('0');
  return [...head, ...zeros, ...tail].slice(0, NETWORK_GROUPS).join(':');
}

const splitGroups = (part: string): string[] => (part ? part.split(':') : []);
