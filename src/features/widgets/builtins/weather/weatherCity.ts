export type WeatherCity = {name: string; latitude: number; longitude: number};

export function readWeatherCity(input: unknown): WeatherCity | null {
    if (!input || typeof input !== 'object') return null;
    const {name, latitude, longitude} = input as Partial<WeatherCity>;
    if (typeof name !== 'string' || !name.trim() || typeof latitude !== 'number'
        || !Number.isFinite(latitude) || Math.abs(latitude) > 90 || typeof longitude !== 'number'
        || !Number.isFinite(longitude) || Math.abs(longitude) > 180) return null;
    return {name: name.trim(), latitude, longitude};
}

export function locationKey(city: WeatherCity | null) {
    return city ? `${city.latitude},${city.longitude}` : 'auto';
}
