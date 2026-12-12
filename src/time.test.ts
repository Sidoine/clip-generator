import {describe,it,expect} from 'vitest';import{formatTime}from'./time';
describe('formatTime',()=>{it('formats seconds as a zero-padded mm:ss clock',()=>{expect(formatTime(0)).toBe('00:00');expect(formatTime(83)).toBe('01:23')})});
