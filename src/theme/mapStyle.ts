/**
 * Google Maps styling. The stock map is loud; muting the POIs and business
 * labels makes the people markers the obvious focus.
 */

export const lightMapStyle = [
  { featureType: 'poi.business', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.park', elementType: 'labels.text', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'road', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#D6E3F5' }] },
  { featureType: 'landscape', elementType: 'geometry', stylers: [{ color: '#F6F7FB' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#FFFFFF' }] },
  { featureType: 'road.arterial', elementType: 'geometry', stylers: [{ color: '#FFFFFF' }] },
];

export const darkMapStyle = [
  { elementType: 'geometry', stylers: [{ color: '#151D2E' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#0B1220' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#8A93AB' }] },
  { featureType: 'poi.business', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'road', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#28324A' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#3A4560' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0A1020' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#1A2B22' }] },
  { featureType: 'administrative', elementType: 'geometry.stroke', stylers: [{ color: '#28324A' }] },
];
