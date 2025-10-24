/**
 * World RPG
 */

class Game {
  constructor() {
    this.state = {
      currentLocation: null,
      inventory: [],
      world: {
        locations: {},
        entities: []
      },
      visitedLocations: new Set()
    };
    
    // DOM elements
    this.logDiv = null;
    this.cmdInput = null;
    this.coordElement = null;
  }

  // Initialize the game
  async init() {
    try {
      // Load data files
      const [roomResponse, entitiesResponse] = await Promise.all([
        fetch('world.geojson'),
        fetch('entities.json')
      ]);
      
      const roomData = await roomResponse.json();
      const entitiesData = await entitiesResponse.json();
      
      // Store original geojson for centroid calculations
      this.originalGeojson = roomData;
      
      // Process world data into simplified structure
      this.state.world = this.processWorldData(roomData, entitiesData);
      this.state.world.entities = entitiesData;
      
      // Set starting location
      this.state.currentLocation = this.findStartLocation();
      
      // Initialize UI elements
      this.logDiv = document.getElementById('log');
      this.cmdInput = document.getElementById('cmd');
      this.coordElement = document.getElementById('coordinates');
      
      // Setup event listeners
      this.setupEventListeners();
      
      // Show initial description
      this.render(true);
      
      console.log('Game: Initialization complete');
      return true;
    } catch (error) {
      console.error('Failed to initialize game:', error);
      if (this.logDiv) {
        this.logDiv.innerHTML += 'Failed to load game data.\n';
      }
      return false;
    }
  }

  // Process world data into simplified structure
  processWorldData(geojson, entities) {
    console.log('Processing world data...');
    const locations = {};
    
    // Process each polygon feature into a location
    geojson.features.forEach(feature => {
      if (feature.geometry.type === 'Polygon') {
        const props = feature.properties;
        const locationId = props.id;
        
        // Process exits with simplified structure
        const exits = (props.exits || []).map(exit => {
          // Take the first destination for simplicity
          const destination = exit.destinations && exit.destinations[0] 
            ? exit.destinations[0] 
            : null;
            
          return {
            direction: exit.dir,
            destination: destination ? destination.to_poly_id : null,
            label: destination ? (destination.label || 'area') : 'area'
          };
        }).filter(exit => exit.destination); // Only keep exits with valid destinations
        
        // Create simplified location object
        locations[locationId] = {
          id: locationId,
          name: props.short_desc || 'Area',
          description: props.long_desc || props.description || 'You are in an area.',
          exits: exits,
          entities: [] // Will be populated later
        };
      }
    });
    
    // Assign entities to locations
    this.assignEntitiesToLocations(locations, entities);
    
    console.log(`Processed ${Object.keys(locations).length} locations`);
    return { locations };
  }

  // Assign entities to their respective locations
  assignEntitiesToLocations(locations, entities) {
    console.log('Assigning entities to locations...');
    
    // For each entity, find which location it belongs to based on position
    entities.forEach(entity => {
      if (entity.position && entity.position.lon !== undefined && entity.position.lat !== undefined) {
        // Find the location that contains this entity's position
        const locationId = this.findLocationForPosition(
          entity.position.lon, 
          entity.position.lat,
          locations
        );
        
        if (locationId && locations[locationId]) {
          locations[locationId].entities.push({
            id: entity.id,
            type: entity.type,
            name: entity.name || entity.shortname,
            shortname: entity.shortname,
            description: entity.description,
            canPickup: entity.canPickup !== false,
            quest_hooks: entity.quest_hooks,
            interactions: entity.interactions,
            hidden_items: entity.hidden_items,
            state: entity.state
          });
        }
      }
    });
    
    console.log('Entity assignment complete');
  }

  // Find which location contains a given position
  findLocationForPosition(lon, lat, locations) {
    
    for (const [locationId, location] of Object.entries(locations)) {
      // We'd need the original geojson to do proper point-in-polygon checks
      // For now, we'll just return the first location as a placeholder
      // In a real implementation, this would use the actual polygon data
      return locationId;
    }
    
    return null;
  }

  // Calculate centroid of a polygon from coordinates
  calculateCentroid(coordinates) {
    if (!coordinates || !coordinates[0] || coordinates[0].length < 3) {
      return null;
    }
    
    const points = coordinates[0]; // Get the outer ring of the polygon
    let sumLat = 0;
    let sumLon = 0;
    
    for (const point of points) {
      sumLon += point[0]; // longitude
      sumLat += point[1]; // latitude
    }
    
    return {
      lon: sumLon / points.length,
      lat: sumLat / points.length
    };
  }

  // Get centroid for a location from the original geojson data
  getLocationCentroid(locationId) {
    if (!this.originalGeojson) return null;
    
    const feature = this.originalGeojson.features.find(f => 
      f.properties && f.properties.id === locationId
    );
    
    if (feature && feature.geometry && feature.geometry.coordinates) {
      return this.calculateCentroid(feature.geometry.coordinates);
    }
    
    return null;
  }

  // Find the starting location
  findStartLocation() {
    // Look for a location with a "start" feature, or fallback to first location
    for (const [id, location] of Object.entries(this.state.world.locations)) {
      // Check if this location has a start feature (would need original geojson for this)
      // For now, just return the first location
      return id;
    }
    
    // Fallback to first location
    const locationIds = Object.keys(this.state.world.locations);
    return locationIds.length > 0 ? locationIds[0] : null;
  }

  // Setup event listeners
  setupEventListeners() {
    if (this.cmdInput) {
      this.cmdInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
          const input = this.cmdInput.value.trim();
          if (input) {
            this.logDiv.innerHTML += `<span class="prompt">> ${input}</span>\n`;
            this.processCommand(input);
            this.cmdInput.value = '';
            this.logDiv.innerHTML += '\n';
          }
        }
      });
    }
  }

  // Process player commands
  processCommand(input) {
    const parts = input.trim().split(/\s+/);
    const command = parts[0].toLowerCase();
    
    switch (command) {
      case 'go':
        this.handleGo(parts.slice(1).join(' '));
        break;
      case 'n':
      case 's':
      case 'e':
      case 'w':
        this.handleMovement(command, parts[1] ? parseFloat(parts[1]) : 1);
        break;
      case 'take':
      case 'get':
        this.handleTake(parts.slice(1).join(' '));
        break;
      case 'drop':
        this.handleDrop(parts.slice(1).join(' '));
        break;
      case 'use':
      case 'u':
        this.handleUse(parts.slice(1).join(' '));
        break;
      case 'look':
      case 'l':
        if (parts.length > 1) {
          this.handleLook(parts.slice(1).join(' '));
        } else {
          this.render(true); // Show long description
        }
        break;
      case 'inventory':
      case 'inv':
        this.handleInventory();
        break;
      case 'i':
      case 'interact':
        if (parts.length > 1) {
          this.handleLook(parts.slice(1).join(' ')); // Treat as examine
        } else {
          this.handleInteract();
        }
        break;
      default:
        this.logDiv.innerHTML += 'Invalid command. Use: go [dir], n/s/e/w, take/drop [item], look/l, inventory, i/interact\n';
    }
  }

  // Handle go command
  handleGo(direction) {
    if (!direction) {
      this.logDiv.innerHTML += 'Go where?\n';
      return;
    }
    
    const normalizedDir = direction.toLowerCase().trim();
    const currentLocation = this.state.world.locations[this.state.currentLocation];
    
    if (!currentLocation) {
      this.logDiv.innerHTML += 'You are lost.\n';
      return;
    }
    
    // First, try to find an exact destination match (e.g., "fountain" or "bridge")
    for (const exit of currentLocation.exits) {
      if (exit.label && exit.label.toLowerCase() === normalizedDir) {
        this.moveToLocation(exit.destination);
        return;
      }
    }
    
    // If no exact destination match, look for direction match
    const matchingExits = currentLocation.exits.filter(e => 
      e.direction.toLowerCase() === normalizedDir
    );
    
    if (matchingExits.length === 0) {
      this.logDiv.innerHTML += `There is no exit '${direction}' here.\n`;
      return;
    }
    
    // If there's only one exit in this direction, use it
    if (matchingExits.length === 1) {
      this.moveToLocation(matchingExits[0].destination);
      return;
    }
    
    // Multiple exits with the same direction - list them
    this.logDiv.innerHTML += `There are multiple exits to the ${direction}. Please specify:\n`;
    matchingExits.forEach((exit, index) => {
      exit.destinations.forEach((dest, destIndex) => {
        const label = dest.label || `exit ${index + 1}.${destIndex + 1}`;
        this.logDiv.innerHTML += `  go ${label}\n`;
      });
    });
  }

  // Move to a new location
  moveToLocation(locationId) {
    if (!locationId || !this.state.world.locations[locationId]) {
      this.logDiv.innerHTML += 'Cannot go that way.\n';
      return;
    }
    
    this.state.currentLocation = locationId;
    this.state.visitedLocations.add(locationId);
    this.logDiv.innerHTML += 'You move to a new area.\n';
    this.render(true); // Show long description of new location
    this.updateCoordinateDisplay();
  }

  // Handle movement commands (n/s/e/w)
  handleMovement(direction, distance = 1) {
    // For simplicity, treat as go command
    this.handleGo(direction);
  }

  // Handle take command
  handleTake(itemId) {
    if (!itemId) {
      this.logDiv.innerHTML += 'Take what?\n';
      return;
    }
    
    const currentLocation = this.state.world.locations[this.state.currentLocation];
    if (!currentLocation) {
      this.logDiv.innerHTML += 'You cannot take anything here.\n';
      return;
    }
    
    const normalizedItemId = itemId.toLowerCase();
    
    // Look for item in location entities
    const itemIndex = currentLocation.entities.findIndex(entity => 
      entity.type === 'item' && 
      (entity.id.toLowerCase() === normalizedItemId ||
       entity.name.toLowerCase() === normalizedItemId ||
       entity.shortname.toLowerCase() === normalizedItemId)
    );
    
    if (itemIndex === -1) {
      this.logDiv.innerHTML += `No item '${itemId}' found here.\n`;
      return;
    }
    
    const item = currentLocation.entities.splice(itemIndex, 1)[0];
    this.state.inventory.push(item);
    
    this.logDiv.innerHTML += `Took ${item.name || item.shortname || item.id}.\n`;
    this.render(); // Update description to reflect removed item
  }

  // Handle drop command
  handleDrop(itemId) {
    if (!itemId) {
      this.logDiv.innerHTML += 'Drop what?\n';
      return;
    }
    
    const normalizedItemId = itemId.toLowerCase();
    
    // Look for item in inventory
    const itemIndex = this.state.inventory.findIndex(item => 
      item.id.toLowerCase() === normalizedItemId ||
      item.name.toLowerCase() === normalizedItemId ||
      item.shortname.toLowerCase() === normalizedItemId
    );
    
    if (itemIndex === -1) {
      this.logDiv.innerHTML += `You don't have '${itemId}'.\n`;
      return;
    }
    
    const item = this.state.inventory.splice(itemIndex, 1)[0];
    const currentLocation = this.state.world.locations[this.state.currentLocation];
    
    if (currentLocation) {
      currentLocation.entities.push(item);
      this.logDiv.innerHTML += `Dropped ${item.name || item.shortname || item.id}.\n`;
      this.render(); // Update description to reflect added item
    } else {
      // Put item back in inventory if we can't drop it
      this.state.inventory.push(item);
      this.logDiv.innerHTML += 'Cannot drop item here.\n';
    }
  }

  // Handle use command
  handleUse(itemId) {
    if (!itemId) {
      this.logDiv.innerHTML += 'Use what?\n';
      return;
    }
    
    const normalizedItemId = itemId.toLowerCase();
    
    // Look for item in inventory
    const item = this.state.inventory.find(item => 
      item.id.toLowerCase() === normalizedItemId ||
      item.name.toLowerCase() === normalizedItemId ||
      item.shortname.toLowerCase() === normalizedItemId
    );
    
    if (!item) {
      this.logDiv.innerHTML += `You don't have '${itemId}'.\n`;
      return;
    }
    
    // Handle quest hooks for use
    if (item.quest_hooks) {
      for (const questHook of item.quest_hooks) {
        if (questHook.type === 'delivery') {
          const currentLocation = this.state.world.locations[this.state.currentLocation];
          if (currentLocation) {
            const destinationEntity = currentLocation.entities.find(e => e.id === questHook.destination);
            if (destinationEntity) {
              this.logDiv.innerHTML += `You successfully delivered the ${item.name} to ${destinationEntity.name}. ${questHook.reward}\n`;
              return;
            }
          }
        } else if (questHook.type === 'combination') {
          const componentItem = this.state.inventory.find(i => i.id === questHook.component);
          if (componentItem) {
            const currentLocation = this.state.world.locations[this.state.currentLocation];
            const resultLocation = currentLocation.entities.find(e => e.id === questHook.result_location);
            if (resultLocation) {
              // Remove both items from inventory
              this.state.inventory = this.state.inventory.filter(i => i.id !== item.id && i.id !== componentItem.id);
              
              // Add a new crafted item
              const newItem = {
                id: 'crafted_' + Date.now(),
                type: 'item',
                name: 'Crafted Item',
                shortname: 'crafted',
                description: 'A newly crafted item created from combining other items.',
                weight: 0.5,
                value: 20
              };
              this.state.inventory.push(newItem);
              
              this.logDiv.innerHTML += `${questHook.reward} You created a new item!\n`;
              return;
            }
          }
        }
      }
    }
    
    // Default use behavior
    if (item.interactions && item.interactions.length > 0) {
      this.logDiv.innerHTML += `You use the ${item.name || item.shortname}.\n`;
      return;
    }
    
    this.logDiv.innerHTML += `You can't use ${item.name || item.shortname} here.\n`;
  }

  // Handle look/examine command
  handleLook(itemId) {
    if (!itemId) {
      this.render(true); // Show long description
      return;
    }
    
    const normalizedItemId = itemId.toLowerCase();
    const currentLocation = this.state.world.locations[this.state.currentLocation];
    
    // Check inventory first
    const inventoryItem = this.state.inventory.find(item => 
      item.id.toLowerCase() === normalizedItemId ||
      item.name.toLowerCase() === normalizedItemId ||
      item.shortname.toLowerCase() === normalizedItemId
    );
    
    if (inventoryItem) {
      if (inventoryItem.description) {
        this.logDiv.innerHTML += inventoryItem.description + '\n';
      } else {
        this.logDiv.innerHTML += `You see ${inventoryItem.name || inventoryItem.shortname}.\n`;
      }
      return;
    }
    
    // Check location entities
    if (currentLocation) {
      const locationEntity = currentLocation.entities.find(entity => 
        (entity.id && entity.id.toLowerCase() === normalizedItemId) ||
        (entity.name && entity.name.toLowerCase() === normalizedItemId) ||
        (entity.shortname && entity.shortname.toLowerCase() === normalizedItemId)
      );
      
      if (locationEntity) {
        if (locationEntity.description) {
          this.logDiv.innerHTML += locationEntity.description + '\n';
        } else {
          this.logDiv.innerHTML += `You see ${locationEntity.name || locationEntity.shortname}.\n`;
        }
        return;
      }
    }
    
    this.logDiv.innerHTML += `You don't see '${itemId}' here or in your inventory.\n`;
  }

  // Handle inventory command
  handleInventory() {
    if (this.state.inventory.length === 0) {
      this.logDiv.innerHTML += 'Your inventory is empty.\n';
      return;
    }
    
    this.logDiv.innerHTML += 'Inventory:\n';
    this.state.inventory.forEach(item => {
      this.logDiv.innerHTML += `  - ${item.name || item.shortname || item.id}\n`;
    });
  }

  // Handle interact command
  handleInteract() {
    const currentLocation = this.state.world.locations[this.state.currentLocation];
    if (!currentLocation) {
      this.logDiv.innerHTML += 'Nothing to interact with here.\n';
      return;
    }
    
    // Check for containers
    const container = currentLocation.entities.find(entity => 
      entity.type === 'container' && entity.state && !entity.state.isOpen
    );
    
    if (container) {
      container.state.isOpen = true;
      if (container.inventory && container.inventory.length > 0) {
        container.inventory.forEach(item => this.state.inventory.push(item));
        container.inventory = [];
        this.logDiv.innerHTML += `You open the ${container.name} and find items inside!\n`;
      } else {
        this.logDiv.innerHTML += `You open the ${container.name}.\n`;
      }
      return;
    }
    
    // Check for hidden items
    const entityWithHiddenItems = currentLocation.entities.find(entity => 
      entity.hidden_items && entity.hidden_items.length > 0
    );
    
    if (entityWithHiddenItems) {
      entityWithHiddenItems.hidden_items.forEach(item => {
        this.state.inventory.push(item);
        this.logDiv.innerHTML += `You found a ${item.name}!\n`;
      });
      entityWithHiddenItems.hidden_items = [];
      return;
    }
    
    // Check for pickup items
    const pickupItem = currentLocation.entities.find(entity => 
      entity.type === 'item' && entity.canPickup !== false
    );
    
    if (pickupItem) {
      this.handleTake(pickupItem.id);
      return;
    }
    
    this.logDiv.innerHTML += 'Nothing to interact with here.\n';
  }

  // Render game state
  render(showLong = false) {
    const currentLocation = this.state.world.locations[this.state.currentLocation];
    if (!currentLocation) {
      if (this.logDiv) {
        this.logDiv.innerHTML += '<span class="description">You are lost in the void.</span>\n';
      }
      return;
    }
    
    // Update coordinate display
    this.updateCoordinateDisplay();
    
    // Show short description
    if (this.logDiv) {
      this.logDiv.innerHTML += `<span class="description">${currentLocation.name}</span>\n`;
      
      // Show long description if requested or first visit
      if (showLong || !this.state.visitedLocations || !this.state.visitedLocations.has(this.state.currentLocation)) {
        this.logDiv.innerHTML += `<span class="description">${currentLocation.description}</span>\n`;
        
        // Show exits
        if (currentLocation.exits.length > 0) {
          const exitDescriptions = currentLocation.exits.map(e => {

            return `${e.direction} ${e.label}`;
          });
          
          let exitText = "";
          if (exitDescriptions.length === 1) {
            exitText = `Exits: ${exitDescriptions[0]}.`;
          } else {
            const lastExit = exitDescriptions.pop();
            exitText = `Exits: ${exitDescriptions.join(', ')}, and ${lastExit}.`;
          }
          this.logDiv.innerHTML += `${exitText}\n`;
        }
        
        // Show visible entities
        if (currentLocation.entities.length > 0) {
          const visibleEntities = currentLocation.entities.slice(0, 3);
          const entityNames = visibleEntities.map(e => e.name || e.shortname || e.id);
          
          let entityText = "";
          if (entityNames.length === 1) {
            entityText = `Nearby, you spot ${entityNames[0]}.`;
          } else {
            const lastEntity = entityNames.pop();
            entityText = `Nearby, you spot ${entityNames.join(', ')}, and ${lastEntity}.`;
          }
          this.logDiv.innerHTML += `${entityText}\n`;
        }
      }
      
      // Show inventory
      const inventoryDisplay = this.state.inventory.length > 0 
        ? this.state.inventory.map(item => item.shortname || item.name || item.id).join(', ')
        : 'empty';
      this.logDiv.innerHTML += `Inventory: ${inventoryDisplay}\n`;
      
      // Scroll to bottom
      this.logDiv.scrollTop = this.logDiv.scrollHeight;
    }
  }

  // Update coordinate display
  updateCoordinateDisplay() {
    if (!this.coordElement || !this.state.currentLocation) return;
    
    const currentLocation = this.state.world.locations[this.state.currentLocation];
    if (!currentLocation) {
      this.coordElement.innerHTML = 'Coordinates: Unknown';
      return;
    }
    
    // Get centroid coordinates for current location
    const centroid = this.getLocationCentroid(this.state.currentLocation);
    
    if (centroid) {
      // Format coordinates nicely
      const lat = centroid.lat.toFixed(6);
      const lon = centroid.lon.toFixed(6);
      const latDir = lat >= 0 ? 'N' : 'S';
      const lonDir = lon >= 0 ? 'E' : 'W';
      
      // Create OpenStreetMap link
      const osmUrl = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}&zoom=18`;
      
      this.coordElement.innerHTML = `
        <a href="${osmUrl}" target="_blank" style="color: #0ff; text-decoration: underline;">
          ${Math.abs(lat)}°${latDir}, ${Math.abs(lon)}°${lonDir}
        </a>
      `;
    } else {
      // Fallback to location ID if centroid calculation fails
      this.coordElement.innerHTML = `Location: ${currentLocation.id}`;
    }
  }
}

// Export for use in HTML
export { Game };
