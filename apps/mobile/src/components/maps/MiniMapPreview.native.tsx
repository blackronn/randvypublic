import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

export interface MiniMapPreviewProps {
  latitude: number;
  longitude: number;
  title?: string;
  style?: StyleProp<ViewStyle>;
}

export function MiniMapPreview({ latitude, longitude, title, style }: MiniMapPreviewProps) {
  return (
    <MapView
      style={[styles.map, style]}
      scrollEnabled={false}
      zoomEnabled={false}
      rotateEnabled={false}
      pitchEnabled={false}
      initialRegion={{
        latitude,
        longitude,
        latitudeDelta: 0.005,
        longitudeDelta: 0.005,
      }}
    >
      <Marker coordinate={{ latitude, longitude }} title={title} />
    </MapView>
  );
}

const styles = StyleSheet.create({
  map: { width: '100%', height: '100%' },
});
